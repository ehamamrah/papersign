//! HTTP plumbing shared by every module: the response envelope, request input,
//! caller information and file streaming.

pub mod client;
pub mod extract;
pub mod files;
pub mod input;

use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::json;

/// `{ "data": ... }` with 200.
pub fn data<T: Serialize>(value: T) -> Response {
    Json(json!({ "data": value })).into_response()
}

/// `{ "data": ... }` with 201.
pub fn created<T: Serialize>(value: T) -> Response {
    (StatusCode::CREATED, Json(json!({ "data": value }))).into_response()
}

pub fn no_content() -> Response {
    StatusCode::NO_CONTENT.into_response()
}
