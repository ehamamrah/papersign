//! The JSON body extractor. Its fields are checked with `platform::validation`.

use axum::{
    extract::{FromRequest, Request},
    http::header,
};
use serde_json::{Map, Value};

use crate::platform::{
    error::{AppError, Details},
    validation::JsonMap,
};

/// A JSON object body. An empty body is treated as `{}` (for optional bodies such
/// as `/void` and `/decline`).
pub struct JsonObject(pub JsonMap);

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
            return Err(AppError::invalid(
                "body",
                "must be sent as application/json",
            ));
        }
        match serde_json::from_slice::<Value>(&bytes) {
            Ok(Value::Object(map)) => Ok(Self(map)),
            Ok(_) => Err(AppError::invalid("body", "must be a JSON object")),
            Err(_) => Err(AppError::validation_msg(
                "Request body is not valid JSON",
                Details::from([("body".into(), vec!["is not valid JSON".into()])]),
            )),
        }
    }
}
