//! Public signing: token lookup, whether a recipient may sign, and validation of
//! submitted field values.

use std::io::Cursor;

use base64::{
    Engine, alphabet,
    engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig},
};
use serde::Serialize;
use serde_json::{Map, Value};
use sqlx::PgConnection;

use crate::{
    config::Config,
    crypto,
    error::Details,
    models::{Document, Field, FieldJson, RECIPIENT_COLUMNS, Recipient},
    services::documents,
};

/// Finds the recipient for a signing token (looked up by digest, then compared
/// in constant time against the recomputed token). Draft documents never have
/// live links, so they are treated as unknown.
pub async fn find_by_token(
    conn: &mut PgConnection,
    config: &Config,
    token: &str,
) -> sqlx::Result<Option<(Recipient, Document)>> {
    if token.is_empty() || token.len() > 128 {
        return Ok(None);
    }
    let digest = crypto::sha256(token.as_bytes()).to_vec();
    let Some(recipient) = sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {RECIPIENT_COLUMNS} FROM recipients WHERE token_digest = $1"
    ))
    .bind(&digest)
    .fetch_optional(&mut *conn)
    .await?
    else {
        return Ok(None);
    };
    if !crypto::constant_time_eq(recipient.signing_token(config).as_bytes(), token.as_bytes()) {
        return Ok(None);
    }
    let Some(document) = documents::get(conn, recipient.document_id).await? else {
        return Ok(None);
    };
    if document.status == "draft" {
        return Ok(None);
    }
    Ok(Some((recipient, document)))
}

/// Why a recipient can't sign right now (`None` = may sign).
pub fn blocked_reason(recipient: &Recipient, document: &Document) -> Option<&'static str> {
    match () {
        _ if document.status == "voided" => Some("voided"),
        _ if document.status == "completed" => Some("document_completed"),
        _ if recipient.status == "signed" => Some("already_signed"),
        _ if recipient.status == "declined" || document.status == "declined" => Some("declined"),
        _ if recipient.status == "pending" => Some("not_your_turn"),
        _ => None,
    }
}

pub fn blocked_message(reason: &str) -> &'static str {
    match reason {
        "voided" => "This document has been voided by the sender",
        "document_completed" => "This document has already been completed",
        "already_signed" => "You have already signed this document",
        "declined" => "This document has been declined",
        "not_your_turn" => "It is not your turn to sign yet",
        _ => "This document cannot be signed",
    }
}

#[derive(Serialize)]
pub struct SessionDocument {
    title: String,
    message: Option<String>,
    page_count: i32,
    owner_name: String,
    status: String,
    has_signed_file: bool,
}

#[derive(Serialize)]
pub struct SessionRecipient {
    name: String,
    email: String,
    status: String,
}

#[derive(Serialize)]
pub struct SigningSession {
    document: SessionDocument,
    recipient: SessionRecipient,
    fields: Vec<FieldJson>,
    can_sign: bool,
    reason: Option<&'static str>,
}

pub async fn session(
    conn: &mut PgConnection,
    recipient: &Recipient,
    document: &Document,
) -> sqlx::Result<SigningSession> {
    let owner = documents::user(conn, document.owner_id).await?;
    let fields = recipient_fields(conn, recipient.id).await?;
    let reason = blocked_reason(recipient, document);
    Ok(SigningSession {
        document: SessionDocument {
            title: document.title.clone(),
            message: document.message.clone(),
            page_count: document.page_count,
            owner_name: owner.name,
            status: document.status.clone(),
            has_signed_file: document.has_signed_file(),
        },
        recipient: SessionRecipient {
            name: recipient.name.clone(),
            email: recipient.email.clone(),
            status: recipient.status.clone(),
        },
        fields: fields
            .iter()
            .map(|f| FieldJson::new(f, recipient.is_signed()))
            .collect(),
        can_sign: reason.is_none(),
        reason,
    })
}

pub async fn recipient_fields(
    conn: &mut PgConnection,
    recipient_id: i64,
) -> sqlx::Result<Vec<Field>> {
    sqlx::query_as::<_, Field>(sql!(
        "SELECT {} FROM fields WHERE recipient_id = $1 ORDER BY page, y, x, id",
        crate::models::FIELD_COLUMNS
    ))
    .bind(recipient_id)
    .fetch_all(conn)
    .await
}

const MAX_TEXT: usize = 1000;
const MAX_IMAGE_BYTES: usize = 2 * 1024 * 1024;
const MAX_IMAGE_SIDE: u32 = 5000;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const DATA_URL_PREFIX: &str = "data:image/png;base64,";

const BASE64: GeneralPurpose = GeneralPurpose::new(
    &alphabet::STANDARD,
    GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent),
);

/// Decodes a PNG data URL into bytes (no image validation).
pub fn decode_data_url(value: &str) -> Option<Vec<u8>> {
    let value = value.trim();
    let prefix = value.get(..DATA_URL_PREFIX.len())?;
    if !prefix.eq_ignore_ascii_case(DATA_URL_PREFIX) {
        return None;
    }
    let data: String = value[DATA_URL_PREFIX.len()..]
        .chars()
        .filter(|c| !c.is_ascii_whitespace())
        .collect();
    BASE64.decode(data).ok()
}

fn png_value(raw: &str) -> Result<String, String> {
    let bytes = decode_data_url(raw).ok_or("must be a PNG data URL")?;
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("image is too large".into());
    }
    if !bytes.starts_with(PNG_SIGNATURE) {
        return Err("must be a PNG image".into());
    }
    // Make sure the stamper will be able to embed it later.
    let mut reader = image::ImageReader::with_format(Cursor::new(&bytes), image::ImageFormat::Png);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_IMAGE_SIDE);
    limits.max_image_height = Some(MAX_IMAGE_SIDE);
    limits.max_alloc = Some(256 * 1024 * 1024);
    reader.limits(limits);
    let image = reader.decode().map_err(|_| "must be a valid PNG image")?;
    if image.width() == 0 || image.height() == 0 {
        return Err("image is empty".into());
    }
    Ok(format!(
        "{DATA_URL_PREFIX}{}",
        base64::engine::general_purpose::STANDARD.encode(&bytes)
    ))
}

/// Validates one value for its field type; `Ok(None)` for an empty value.
pub fn normalize_value(field: &Field, raw: &Value) -> Result<Option<String>, String> {
    let raw = match raw {
        Value::Null => return Ok(None),
        Value::String(s) => s.clone(),
        Value::Bool(b) => b.to_string(),
        Value::Number(n) => n.to_string(),
        _ => return Err("must be a string".into()),
    };
    if raw.trim().is_empty() {
        return Ok(None);
    }
    let value = raw.trim();
    match field.field_type.as_str() {
        "signature" | "initials" => png_value(value).map(Some),
        "date" => {
            let format = time::macros::format_description!("[year]-[month]-[day]");
            if value.len() != 10 {
                return Err("must be a date formatted YYYY-MM-DD".into());
            }
            time::Date::parse(value, format)
                .map(|_| Some(value.to_string()))
                .map_err(|_| "must be a valid date formatted YYYY-MM-DD".into())
        }
        "checkbox" => match value.to_ascii_lowercase().as_str() {
            v @ ("true" | "false") => Ok(Some(v.to_string())),
            _ => Err("must be \"true\" or \"false\"".into()),
        },
        _ => {
            if value.chars().count() > MAX_TEXT {
                Err(format!("is too long (maximum is {MAX_TEXT} characters)"))
            } else {
                Ok(Some(value.to_string()))
            }
        }
    }
}

/// Validates a `/complete` body against the recipient's own fields.
/// Keys follow CR-002: `fields.<id>`, `consent`, `fields[<index>].id`.
pub fn validate_submission(
    body: &Map<String, Value>,
    own_fields: &[Field],
) -> Result<Vec<(i64, Option<String>)>, Details> {
    let mut errors = Details::new();
    fn add(errors: &mut Details, k: String, m: String) {
        errors.entry(k).or_default().push(m);
    }

    let consent = matches!(body.get("consent"), Some(Value::Bool(true)))
        || matches!(body.get("consent"), Some(Value::String(s)) if s == "true");
    if !consent {
        add(&mut errors, "consent".into(), "must be accepted".into());
    }

    let entries = match body.get("fields") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => items.clone(),
        Some(_) => {
            add(&mut errors, "fields".into(), "must be an array".into());
            Vec::new()
        }
    };

    let mut values: Vec<(i64, Option<String>)> = Vec::new();
    for (index, entry) in entries.iter().enumerate() {
        let Value::Object(entry) = entry else {
            add(
                &mut errors,
                format!("fields[{index}].id"),
                "must be an object with id and value".into(),
            );
            continue;
        };
        let id = entry.get("id").and_then(crate::input::as_i64);
        let Some(field) = id.and_then(|id| own_fields.iter().find(|f| f.id == id)) else {
            match id {
                Some(id) => add(
                    &mut errors,
                    format!("fields.{id}"),
                    "is not one of your fields".into(),
                ),
                None => add(
                    &mut errors,
                    format!("fields[{index}].id"),
                    "is not one of your fields".into(),
                ),
            }
            continue;
        };
        match normalize_value(field, entry.get("value").unwrap_or(&Value::Null)) {
            Ok(v) => {
                values.retain(|(fid, _)| *fid != field.id);
                values.push((field.id, v));
            }
            Err(m) => add(&mut errors, format!("fields.{}", field.id), m),
        }
    }

    for field in own_fields.iter().filter(|f| f.required) {
        let key = format!("fields.{}", field.id);
        let filled = values.iter().any(|(id, v)| *id == field.id && v.is_some());
        if !filled && !errors.contains_key(&key) {
            add(&mut errors, key, "is required".into());
        }
    }

    if errors.is_empty() {
        // Fields not submitted are stored as empty.
        Ok(own_fields
            .iter()
            .map(|f| {
                let v = values
                    .iter()
                    .find(|(id, _)| *id == f.id)
                    .and_then(|(_, v)| v.clone());
                (f.id, v)
            })
            .collect())
    } else {
        Err(errors)
    }
}
