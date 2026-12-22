use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{get, post},
};

use crate::state::AppState;

mod auth;
mod documents;
mod fields;
mod recipients;
mod setup;
mod signing;
mod users;

pub fn api() -> Router<AppState> {
    Router::new()
        .route("/setup", get(setup::show).post(setup::create))
        .route("/auth/login", post(auth::login))
        .route("/auth/logout", axum::routing::delete(auth::logout))
        .route("/auth/me", get(auth::me))
        .route("/profile", axum::routing::patch(auth::update_profile))
        .route("/users", get(users::index).post(users::create))
        .route(
            "/users/{id}",
            axum::routing::patch(users::update).delete(users::destroy),
        )
        .route(
            "/documents",
            get(documents::index)
                .post(documents::create)
                .layer(DefaultBodyLimit::max(
                    documents::MAX_UPLOAD_BYTES + 1024 * 1024,
                )),
        )
        .route(
            "/documents/{id}",
            get(documents::show)
                .patch(documents::update)
                .delete(documents::destroy),
        )
        .route("/documents/{id}/send", post(documents::send))
        .route("/documents/{id}/void", post(documents::void))
        .route("/documents/{id}/file", get(documents::file))
        .route("/documents/{id}/signed_file", get(documents::signed_file))
        .route("/documents/{id}/audit_events", get(documents::audit_events))
        .route("/documents/{id}/recipients", post(recipients::create))
        .route(
            "/documents/{id}/recipients/{recipient_id}",
            axum::routing::patch(recipients::update).delete(recipients::destroy),
        )
        .route(
            "/documents/{id}/recipients/{recipient_id}/remind",
            post(recipients::remind),
        )
        .route(
            "/documents/{id}/fields",
            axum::routing::put(fields::replace),
        )
        .route("/sign/{token}", get(signing::show))
        .route("/sign/{token}/file", get(signing::file))
        .route("/sign/{token}/signed_file", get(signing::signed_file))
        .route(
            "/sign/{token}/complete",
            post(signing::complete).layer(DefaultBodyLimit::max(16 * 1024 * 1024)),
        )
        .route("/sign/{token}/decline", post(signing::decline))
}

pub use crate::platform::{
    db::is_unique_violation,
    http::{created, data, no_content},
};
