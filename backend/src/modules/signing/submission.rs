//! Validates what a recipient submits for their fields.

use std::io::Cursor;

use serde_json::Value;

use crate::modules::documents::Field;
use crate::platform::{
    error::Details,
    png_data_url,
    validation::{JsonMap, as_i64},
};

const MAX_TEXT: usize = 1000;
const MAX_IMAGE_BYTES: usize = 2 * 1024 * 1024;
const MAX_IMAGE_SIDE: u32 = 5000;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

fn png_value(raw: &str) -> Result<String, String> {
    let bytes = png_data_url::decode(raw).ok_or("must be a PNG data URL")?;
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
    Ok(png_data_url::encode(&bytes))
}

/// Validates one value for its field type; `Ok(None)` for an empty value.
fn normalize_value(field: &Field, raw: &Value) -> Result<Option<String>, String> {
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
pub fn validate(
    body: &JsonMap,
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
        let id = entry.get("id").and_then(as_i64);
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
