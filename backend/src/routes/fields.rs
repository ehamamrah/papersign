//! `PUT /documents/{id}/fields` replaces the whole field set of a draft.
//! Validation errors are keyed `fields[<index>].<attribute>` (CR-002).

use std::collections::HashSet;

use axum::{
    extract::{Path, State},
    response::Response,
};
use serde_json::Value;

use super::data;
use crate::{
    error::{AppError, AppResult},
    models::FIELD_TYPES,
    modules::accounts::AuthUser,
    platform::http::input::JsonObject,
    platform::validation::{Errors, as_f64, as_i64},
    services::documents,
    state::AppState,
};

const EPSILON: f64 = 1e-6;
/// Upper bound on fields per document: keeps one request from inserting an
/// unbounded number of rows (a 1 MiB body could otherwise hold ~10k fields).
const MAX_FIELDS: usize = 500;

struct FieldInput {
    id: Option<i64>,
    recipient_id: i64,
    field_type: String,
    page: i32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    required: bool,
    label: Option<String>,
}

/// Column-wise copy of a batch of fields, bound as arrays for `UNNEST`.
struct Columns<'a> {
    recipient_id: Vec<i64>,
    field_type: Vec<&'a str>,
    page: Vec<i32>,
    x: Vec<f64>,
    y: Vec<f64>,
    width: Vec<f64>,
    height: Vec<f64>,
    required: Vec<bool>,
    label: Vec<Option<&'a str>>,
}

impl<'a> Columns<'a> {
    fn of(fields: &[&'a FieldInput]) -> Self {
        Self {
            recipient_id: fields.iter().map(|f| f.recipient_id).collect(),
            field_type: fields.iter().map(|f| f.field_type.as_str()).collect(),
            page: fields.iter().map(|f| f.page).collect(),
            x: fields.iter().map(|f| f.x).collect(),
            y: fields.iter().map(|f| f.y).collect(),
            width: fields.iter().map(|f| f.width).collect(),
            height: fields.iter().map(|f| f.height).collect(),
            required: fields.iter().map(|f| f.required).collect(),
            label: fields.iter().map(|f| f.label.as_deref()).collect(),
        }
    }
}

pub async fn replace(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    if doc.status != "draft" {
        return Err(AppError::invalid_state(
            "Fields can only be changed while the document is a draft",
        ));
    }

    let no_fields = Vec::new();
    let entries = match body.get("fields") {
        None => return Err(AppError::invalid("fields", "is required")),
        Some(Value::Null) => &no_fields,
        Some(Value::Array(items)) => items,
        Some(_) => return Err(AppError::invalid("fields", "must be an array")),
    };
    if entries.len() > MAX_FIELDS {
        return Err(AppError::invalid(
            "fields",
            &format!("must contain at most {MAX_FIELDS} fields"),
        ));
    }

    let recipient_ids: HashSet<i64> =
        sqlx::query_scalar::<_, i64>("SELECT id FROM recipients WHERE document_id = $1")
            .bind(doc.id)
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();
    let existing_ids: HashSet<i64> =
        sqlx::query_scalar::<_, i64>("SELECT id FROM fields WHERE document_id = $1")
            .bind(doc.id)
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();

    let mut errors = Errors::new();
    let mut inputs = Vec::with_capacity(entries.len());
    let mut seen_ids = HashSet::new();

    for (index, entry) in entries.iter().enumerate() {
        let p = format!("fields[{index}]");
        let Value::Object(f) = entry else {
            errors.add(p, "must be an object");
            continue;
        };

        let id = match f.get("id") {
            None | Some(Value::Null) => None,
            Some(v) => match as_i64(v) {
                Some(id) if existing_ids.contains(&id) => {
                    if !seen_ids.insert(id) {
                        errors.add(format!("{p}.id"), "is listed more than once");
                    }
                    Some(id)
                }
                _ => {
                    errors.add(format!("{p}.id"), "does not belong to this document");
                    None
                }
            },
        };

        let recipient_id = match f.get("recipient_id").and_then(as_i64) {
            Some(r) if recipient_ids.contains(&r) => r,
            _ => {
                errors.add(
                    format!("{p}.recipient_id"),
                    "does not belong to this document",
                );
                0
            }
        };

        let field_type = match f.get("field_type") {
            Some(Value::String(t)) if FIELD_TYPES.contains(&t.as_str()) => t.clone(),
            _ => {
                errors.add(format!("{p}.field_type"), "is not a valid field type");
                String::new()
            }
        };

        let page = match f.get("page").and_then(as_i64) {
            Some(n) if n >= 1 && n <= doc.page_count as i64 => n as i32,
            Some(_) => {
                errors.add(
                    format!("{p}.page"),
                    format!("must be between 1 and {}", doc.page_count),
                );
                0
            }
            None => {
                errors.add(format!("{p}.page"), "must be an integer");
                0
            }
        };

        let mut num = |key: &str, min_inclusive: bool| -> f64 {
            match f.get(key).and_then(as_f64) {
                Some(v) if (min_inclusive && v >= 0.0 || !min_inclusive && v > 0.0) && v <= 1.0 => {
                    v
                }
                Some(_) if min_inclusive => {
                    errors.add(format!("{p}.{key}"), "must be between 0 and 1");
                    f64::NAN
                }
                Some(_) => {
                    errors.add(format!("{p}.{key}"), "must be greater than 0 and at most 1");
                    f64::NAN
                }
                None => {
                    errors.add(format!("{p}.{key}"), "must be a number");
                    f64::NAN
                }
            }
        };
        let x = num("x", true);
        let y = num("y", true);
        let width = num("width", false);
        let height = num("height", false);
        if x + width > 1.0 + EPSILON {
            errors.add(format!("{p}.width"), "x + width must be at most 1");
        }
        if y + height > 1.0 + EPSILON {
            errors.add(format!("{p}.height"), "y + height must be at most 1");
        }

        let required = match f.get("required") {
            None | Some(Value::Null) => true,
            Some(Value::Bool(b)) => *b,
            Some(Value::String(s)) if s == "true" || s == "false" => s == "true",
            Some(_) => {
                errors.add(format!("{p}.required"), "must be true or false");
                true
            }
        };

        let label = match f.get("label") {
            None | Some(Value::Null) => None,
            Some(Value::String(s)) => {
                let s = s.trim();
                if s.chars().count() > 120 {
                    errors.add(
                        format!("{p}.label"),
                        "is too long (maximum is 120 characters)",
                    );
                }
                (!s.is_empty()).then(|| s.to_string())
            }
            Some(_) => {
                errors.add(format!("{p}.label"), "must be a string");
                None
            }
        };

        let prefix = format!("{p}.");
        if !errors.0.keys().any(|k| k.starts_with(&prefix)) {
            inputs.push(FieldInput {
                id,
                recipient_id,
                field_type,
                page,
                // Clamp float noise so the DB checks always hold.
                x,
                y,
                width: width.min(1.0 - x).max(f64::MIN_POSITIVE),
                height: height.min(1.0 - y).max(f64::MIN_POSITIVE),
                required,
                label,
            });
        }
    }
    errors.into_result()?;

    let kept: Vec<i64> = inputs.iter().filter_map(|f| f.id).collect();
    sqlx::query("DELETE FROM fields WHERE document_id = $1 AND NOT (id = ANY($2))")
        .bind(doc.id)
        .bind(&kept)
        .execute(&mut *tx)
        .await?;
    // Two set-based statements (UNNEST) instead of one round trip per field.
    let (updates, inserts): (Vec<&FieldInput>, Vec<&FieldInput>) =
        inputs.iter().partition(|f| f.id.is_some());
    if !updates.is_empty() {
        let cols = Columns::of(&updates);
        sqlx::query(
            "UPDATE fields f SET recipient_id = u.recipient_id, field_type = u.field_type,
                 page = u.page, x = u.x, y = u.y, width = u.width, height = u.height,
                 required = u.required, label = u.label, updated_at = now()
             FROM UNNEST($2::int8[], $3::int8[], $4::text[], $5::int4[], $6::float8[],
                         $7::float8[], $8::float8[], $9::float8[], $10::bool[], $11::text[])
                  AS u(id, recipient_id, field_type, page, x, y, width, height, required, label)
             WHERE f.id = u.id AND f.document_id = $1",
        )
        .bind(doc.id)
        .bind(
            updates
                .iter()
                .map(|f| f.id.unwrap_or_default())
                .collect::<Vec<_>>(),
        )
        .bind(&cols.recipient_id)
        .bind(&cols.field_type)
        .bind(&cols.page)
        .bind(&cols.x)
        .bind(&cols.y)
        .bind(&cols.width)
        .bind(&cols.height)
        .bind(&cols.required)
        .bind(&cols.label)
        .execute(&mut *tx)
        .await?;
    }
    if !inserts.is_empty() {
        let cols = Columns::of(&inserts);
        sqlx::query(
            "INSERT INTO fields (document_id, recipient_id, field_type, page, x, y, width,
                 height, required, label)
             SELECT $1, * FROM UNNEST($2::int8[], $3::text[], $4::int4[], $5::float8[],
                 $6::float8[], $7::float8[], $8::float8[], $9::bool[], $10::text[])",
        )
        .bind(doc.id)
        .bind(&cols.recipient_id)
        .bind(&cols.field_type)
        .bind(&cols.page)
        .bind(&cols.x)
        .bind(&cols.y)
        .bind(&cols.width)
        .bind(&cols.height)
        .bind(&cols.required)
        .bind(&cols.label)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query("UPDATE documents SET updated_at = now() WHERE id = $1")
        .bind(doc.id)
        .execute(&mut *tx)
        .await?;

    let fields = documents::fields(&mut tx, doc.id).await?;
    let recipients = documents::recipients(&mut tx, doc.id).await?;
    tx.commit().await?;
    Ok(data(documents::fields_json(&fields, &recipients)))
}
