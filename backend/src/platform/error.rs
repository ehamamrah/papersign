use std::collections::BTreeMap;

use axum::{
    Json,
    extract::rejection::{JsonRejection, PathRejection, QueryRejection},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde_json::json;

/// `error.details`: attribute → messages.
pub type Details = BTreeMap<String, Vec<String>>;

/// Every error an endpoint can return, mapped to the contract's error envelope.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Unauthorized(String),
    #[error("{0}")]
    Forbidden(String),
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    InvalidState(String),
    #[error("{message}")]
    Validation { message: String, details: Details },
    #[error("{message}")]
    NotReady { message: String, details: Details },
    #[error("method not allowed")]
    MethodNotAllowed,
    #[error("too many requests")]
    RateLimited,
    #[error(transparent)]
    Internal(#[from] anyhow::Error),
}

pub type AppResult<T> = Result<T, AppError>;

impl AppError {
    pub fn not_found() -> Self {
        Self::NotFound("Not found".into())
    }

    pub fn unauthorized() -> Self {
        Self::Unauthorized("Your session has expired. Please sign in again.".into())
    }

    pub fn forbidden(message: impl Into<String>) -> Self {
        Self::Forbidden(message.into())
    }

    pub fn invalid_state(message: impl Into<String>) -> Self {
        Self::InvalidState(message.into())
    }

    pub fn validation(details: Details) -> Self {
        Self::Validation {
            message: "Validation failed".into(),
            details,
        }
    }

    pub fn validation_msg(message: impl Into<String>, details: Details) -> Self {
        Self::Validation {
            message: message.into(),
            details,
        }
    }

    /// Single-attribute validation error.
    pub fn invalid(attribute: &str, message: &str) -> Self {
        let mut details = Details::new();
        details.insert(attribute.to_string(), vec![message.to_string()]);
        Self::validation(details)
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        Self::Internal(err.into())
    }
}

impl From<std::io::Error> for AppError {
    fn from(err: std::io::Error) -> Self {
        Self::Internal(err.into())
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message, details) = match self {
            Self::Unauthorized(m) => (StatusCode::UNAUTHORIZED, "unauthorized", m, None),
            Self::Forbidden(m) => (StatusCode::FORBIDDEN, "forbidden", m, None),
            Self::NotFound(m) => (StatusCode::NOT_FOUND, "not_found", m, None),
            Self::InvalidState(m) => (StatusCode::CONFLICT, "invalid_state", m, None),
            Self::Validation { message, details } => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "validation_failed",
                message,
                Some(details),
            ),
            Self::NotReady { message, details } => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "not_ready",
                message,
                Some(details),
            ),
            Self::MethodNotAllowed => (
                StatusCode::METHOD_NOT_ALLOWED,
                "method_not_allowed",
                "This method is not allowed here".to_string(),
                None,
            ),
            Self::RateLimited => (
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                "Too many requests. Please wait a moment and try again.".to_string(),
                None,
            ),
            Self::Internal(err) => {
                tracing::error!(error = ?err, "request failed");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "server_error",
                    "Something went wrong. Please try again.".to_string(),
                    None,
                )
            }
        };
        error_response(status, code, &message, details)
    }
}

pub fn error_response(
    status: StatusCode,
    code: &str,
    message: &str,
    details: Option<Details>,
) -> Response {
    let mut error = json!({ "code": code, "message": message });
    if let Some(details) = details.filter(|d| !d.is_empty()) {
        error["details"] = json!(details);
    }
    (status, Json(json!({ "error": error }))).into_response()
}

impl From<JsonRejection> for AppError {
    fn from(rejection: JsonRejection) -> Self {
        let message = match rejection {
            JsonRejection::MissingJsonContentType(_) => "must be sent as application/json",
            JsonRejection::BytesRejection(_) => "could not be read",
            _ => "is not valid JSON",
        };
        Self::validation_msg("Request body is not valid JSON", {
            let mut d = Details::new();
            d.insert("body".into(), vec![message.into()]);
            d
        })
    }
}

impl From<PathRejection> for AppError {
    fn from(_: PathRejection) -> Self {
        // A non-numeric id can never match a resource.
        Self::not_found()
    }
}

impl From<QueryRejection> for AppError {
    fn from(_: QueryRejection) -> Self {
        Self::invalid("query", "is invalid")
    }
}
