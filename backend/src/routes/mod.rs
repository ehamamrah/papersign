use axum::{
    Json, Router,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use serde::Serialize;
use serde_json::json;

use crate::state::AppState;

mod auth;
mod setup;
mod users;

pub fn api() -> Router<AppState> {
    Router::new()
        .route("/setup", get(setup::show).post(setup::create))
        .route("/auth/login", post(auth::login))
        .route("/auth/logout", axum::routing::delete(auth::logout))
        .route("/auth/me", get(auth::me))
        .route("/profile", axum::routing::patch(auth::update_profile))
        .route("/users", get(users::index).post(users::create))
        .route("/users/{id}", axum::routing::patch(users::update).delete(users::destroy))
}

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

/// True when a database error is a unique-constraint violation.
pub fn is_unique_violation(err: &sqlx::Error) -> bool {
    matches!(err, sqlx::Error::Database(db) if db.code().as_deref() == Some("23505"))
}
