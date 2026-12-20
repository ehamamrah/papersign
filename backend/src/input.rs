//! Request-body helpers. Bodies are read as a JSON object and validated field by
//! field so every problem ends up in `error.details` under the attribute's name.

use axum::{
    extract::{FromRequest, Request},
    http::header,
};
use serde_json::{Map, Value};

use crate::error::{AppError, Details};

/// A JSON object body. An empty body is treated as `{}` (for optional bodies such
/// as `/void` and `/decline`).
pub struct JsonObject(pub Map<String, Value>);

impl<S: Send + Sync> FromRequest<S> for JsonObject {
    type Rejection = AppError;

    async fn from_request(req: Request, state: &S) -> Result<Self, Self::Rejection> {
        let has_json_type = req
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .map(|v| v.to_ascii_lowercase().starts_with("application/json"))
            .unwrap_or(false);
        let bytes = axum::body::Bytes::from_request(req, state)
            .await
            .map_err(|_| AppError::invalid("body", "could not be read"))?;
        if bytes.iter().all(u8::is_ascii_whitespace) {
            return Ok(Self(Map::new()));
        }
        if !has_json_type {
            return Err(AppError::invalid("body", "must be sent as application/json"));
        }
        match serde_json::from_slice::<Value>(&bytes) {
            Ok(Value::Object(map)) => Ok(Self(map)),
            Ok(_) => Err(AppError::invalid("body", "must be a JSON object")),
            Err(_) => Err(AppError::validation_msg(
                "Request body is not valid JSON",
                one("body", "is not valid JSON"),
            )),
        }
    }
}

pub fn one(attribute: &str, message: &str) -> Details {
    let mut d = Details::new();
    d.insert(attribute.into(), vec![message.into()]);
    d
}

/// Collects validation messages keyed by attribute.
#[derive(Default)]
pub struct Errors(pub Details);

impl Errors {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&mut self, attribute: impl Into<String>, message: impl Into<String>) {
        self.0
            .entry(attribute.into())
            .or_default()
            .push(message.into());
    }

    pub fn has(&self, attribute: &str) -> bool {
        self.0.contains_key(attribute)
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn into_result(self) -> Result<(), AppError> {
        if self.0.is_empty() {
            Ok(())
        } else {
            Err(AppError::validation(self.0))
        }
    }
}

/// A present key holding a string, `null` (→ `Some(None)`), or absent (→ `None`).
pub fn opt_string(
    map: &Map<String, Value>,
    key: &str,
    attr: &str,
    errors: &mut Errors,
) -> Option<Option<String>> {
    match map.get(key) {
        None => None,
        Some(Value::Null) => Some(None),
        Some(Value::String(s)) => Some(Some(s.clone())),
        Some(_) => {
            errors.add(attr, "must be a string");
            None
        }
    }
}

/// A string that is trimmed; absent or null become `None`.
pub fn trimmed(map: &Map<String, Value>, key: &str, errors: &mut Errors) -> Option<String> {
    opt_string(map, key, key, errors)
        .flatten()
        .map(|s| s.trim().to_string())
}

pub fn opt_bool(map: &Map<String, Value>, key: &str, attr: &str, errors: &mut Errors) -> Option<bool> {
    match map.get(key) {
        None | Some(Value::Null) => None,
        Some(Value::Bool(b)) => Some(*b),
        Some(Value::String(s)) if s == "true" || s == "1" => Some(true),
        Some(Value::String(s)) if s == "false" || s == "0" => Some(false),
        Some(_) => {
            errors.add(attr, "must be true or false");
            None
        }
    }
}

/// An integer, also accepting integral floats and numeric strings.
pub fn as_i64(value: &Value) -> Option<i64> {
    match value {
        Value::Number(n) => n
            .as_i64()
            .or_else(|| n.as_f64().filter(|f| f.fract() == 0.0 && f.abs() < 1e15).map(|f| f as i64)),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

pub fn as_f64(value: &Value) -> Option<f64> {
    match value {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
    .filter(|f| f.is_finite())
}

const EMAIL_MAX: usize = 254;

/// Basic shape check matching what mail servers accept: `local@domain.tld`.
pub fn valid_email(email: &str) -> bool {
    if email.len() > EMAIL_MAX || email.chars().any(char::is_whitespace) {
        return false;
    }
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    if local.is_empty() || domain.contains('@') {
        return false;
    }
    match domain.rsplit_once('.') {
        Some((host, tld)) => !host.is_empty() && !tld.is_empty(),
        None => false,
    }
}

/// Validates and normalizes a person's name (required, ≤ 120 chars).
pub fn validate_name(value: Option<&str>, errors: &mut Errors) -> Option<String> {
    let name = value.map(str::trim).unwrap_or_default();
    if name.is_empty() {
        errors.add("name", "can't be blank");
        None
    } else if name.chars().count() > 120 {
        errors.add("name", "is too long (maximum is 120 characters)");
        None
    } else {
        Some(name.to_string())
    }
}

/// Validates and normalizes an email address (required, lower-cased).
pub fn validate_email(value: Option<&str>, errors: &mut Errors) -> Option<String> {
    let email = value.map(|e| e.trim().to_lowercase()).unwrap_or_default();
    if email.is_empty() {
        errors.add("email", "can't be blank");
        None
    } else if !valid_email(&email) {
        errors.add("email", "is not a valid email address");
        None
    } else {
        Some(email)
    }
}

pub fn validate_password(value: &str, attr: &str, errors: &mut Errors) {
    let len = value.chars().count();
    if len < 8 {
        errors.add(attr, "is too short (minimum is 8 characters)");
    } else if len > 128 {
        errors.add(attr, "is too long (maximum is 128 characters)");
    }
}
