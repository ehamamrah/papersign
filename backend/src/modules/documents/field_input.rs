//! Validates the field set sent to `PUT /documents/{id}/fields`.
//! Errors are keyed `fields[<index>].<attribute>` (CR-002).

use std::collections::HashSet;

use serde_json::Value;

use super::{domain::FIELD_TYPES, repo::fields::NewField};
use crate::platform::{
    error::{AppError, AppResult},
    validation::{Errors, JsonMap, as_f64, as_i64},
};

const EPSILON: f64 = 1e-6;
/// Upper bound on fields per document: keeps one request from inserting an
/// unbounded number of rows (a 1 MiB body could otherwise hold ~10k fields).
const MAX_FIELDS: usize = 500;

/// What a field of this document may refer to.
pub struct Allowed {
    pub recipient_ids: HashSet<i64>,
    pub field_ids: HashSet<i64>,
    pub page_count: i32,
}

/// The `fields` array of the body, not validated yet.
pub fn entries(body: &JsonMap) -> AppResult<&[Value]> {
    let entries = match body.get("fields") {
        None => return Err(AppError::invalid("fields", "is required")),
        Some(Value::Null) => &[],
        Some(Value::Array(items)) => items.as_slice(),
        Some(_) => return Err(AppError::invalid("fields", "must be an array")),
    };
    if entries.len() > MAX_FIELDS {
        return Err(AppError::invalid(
            "fields",
            &format!("must contain at most {MAX_FIELDS} fields"),
        ));
    }
    Ok(entries)
}

pub fn parse(entries: &[Value], allowed: &Allowed) -> AppResult<Vec<NewField>> {
    let mut errors = Errors::new();
    let mut seen_ids = HashSet::new();
    let mut fields = Vec::with_capacity(entries.len());
    for (index, entry) in entries.iter().enumerate() {
        let path = format!("fields[{index}]");
        let Value::Object(attributes) = entry else {
            errors.add(path, "must be an object");
            continue;
        };
        let mut entry = Entry {
            attributes,
            path,
            errors: &mut errors,
            valid: true,
        };
        if let Some(field) = entry.parse(allowed, &mut seen_ids) {
            fields.push(field);
        }
    }
    errors.into_result()?;
    Ok(fields)
}

/// One element of the array. Every attribute is checked, so the client gets all
/// the problems at once; after a problem the parsed value is a placeholder.
struct Entry<'a> {
    attributes: &'a JsonMap,
    /// `fields[<index>]`
    path: String,
    errors: &'a mut Errors,
    valid: bool,
}

impl Entry<'_> {
    fn parse(&mut self, allowed: &Allowed, seen_ids: &mut HashSet<i64>) -> Option<NewField> {
        let id = self.id(allowed, seen_ids);
        let recipient_id = self.recipient_id(allowed);
        let field_type = self.field_type();
        let page = self.page(allowed.page_count);
        let x = self.position("x");
        let y = self.position("y");
        let width = self.size("width");
        let height = self.size("height");
        if x + width > 1.0 + EPSILON {
            self.error("width", "x + width must be at most 1");
        }
        if y + height > 1.0 + EPSILON {
            self.error("height", "y + height must be at most 1");
        }
        let required = self.required();
        let label = self.label();
        self.valid.then(|| NewField {
            id,
            recipient_id,
            field_type,
            page,
            x,
            y,
            // Clamp float noise so the DB checks always hold.
            width: width.min(1.0 - x).max(f64::MIN_POSITIVE),
            height: height.min(1.0 - y).max(f64::MIN_POSITIVE),
            required,
            label,
        })
    }

    fn error(&mut self, attribute: &str, message: impl Into<String>) {
        self.valid = false;
        self.errors
            .add(format!("{}.{attribute}", self.path), message);
    }

    fn id(&mut self, allowed: &Allowed, seen_ids: &mut HashSet<i64>) -> Option<i64> {
        let value = self.attributes.get("id").filter(|v| !v.is_null())?;
        match as_i64(value) {
            Some(id) if allowed.field_ids.contains(&id) => {
                if !seen_ids.insert(id) {
                    self.error("id", "is listed more than once");
                }
                Some(id)
            }
            _ => {
                self.error("id", "does not belong to this document");
                None
            }
        }
    }

    fn recipient_id(&mut self, allowed: &Allowed) -> i64 {
        match self.attributes.get("recipient_id").and_then(as_i64) {
            Some(id) if allowed.recipient_ids.contains(&id) => id,
            _ => {
                self.error("recipient_id", "does not belong to this document");
                0
            }
        }
    }

    fn field_type(&mut self) -> String {
        match self.attributes.get("field_type") {
            Some(Value::String(t)) if FIELD_TYPES.contains(&t.as_str()) => t.clone(),
            _ => {
                self.error("field_type", "is not a valid field type");
                String::new()
            }
        }
    }

    fn page(&mut self, page_count: i32) -> i32 {
        match self.attributes.get("page").and_then(as_i64) {
            Some(n) if n >= 1 && n <= page_count as i64 => n as i32,
            Some(_) => {
                self.error("page", format!("must be between 1 and {page_count}"));
                0
            }
            None => {
                self.error("page", "must be an integer");
                0
            }
        }
    }

    /// `x` or `y`: a fraction of the page, zero included.
    fn position(&mut self, key: &str) -> f64 {
        self.fraction(key, |v| (0.0..=1.0).contains(&v), "must be between 0 and 1")
    }

    /// `width` or `height`: a fraction of the page, never zero.
    fn size(&mut self, key: &str) -> f64 {
        self.fraction(
            key,
            |v| v > 0.0 && v <= 1.0,
            "must be greater than 0 and at most 1",
        )
    }

    /// NaN after a problem, which also silences the checks on the sums.
    fn fraction(&mut self, key: &str, in_range: fn(f64) -> bool, message: &str) -> f64 {
        match self.attributes.get(key).and_then(as_f64) {
            Some(v) if in_range(v) => v,
            Some(_) => {
                self.error(key, message);
                f64::NAN
            }
            None => {
                self.error(key, "must be a number");
                f64::NAN
            }
        }
    }

    fn required(&mut self) -> bool {
        match self.attributes.get("required") {
            None | Some(Value::Null) => true,
            Some(Value::Bool(b)) => *b,
            Some(Value::String(s)) if s == "true" || s == "false" => s == "true",
            Some(_) => {
                self.error("required", "must be true or false");
                true
            }
        }
    }

    fn label(&mut self) -> Option<String> {
        match self.attributes.get("label") {
            None | Some(Value::Null) => None,
            Some(Value::String(s)) => {
                let s = s.trim();
                if s.chars().count() > 120 {
                    self.error("label", "is too long (maximum is 120 characters)");
                }
                (!s.is_empty()).then(|| s.to_string())
            }
            Some(_) => {
                self.error("label", "must be a string");
                None
            }
        }
    }
}
