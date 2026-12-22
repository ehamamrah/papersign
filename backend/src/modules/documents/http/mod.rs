//! `/documents` and everything below it.

mod documents;
mod recipients;
mod upload;

use std::sync::Arc;

use axum::{
    Router,
    extract::{DefaultBodyLimit, FromRef},
    routing::{get, patch, post, put},
};
use sqlx::PgPool;

use super::{
    events::DocumentEvents,
    links::SigningLinks,
    service::{Drafting, Library, Lifecycle, MAX_UPLOAD_BYTES},
};
use crate::modules::accounts::Authenticator;
use crate::platform::{jobs::WorkerSignal, ratelimit::RateLimiter, storage::FileStorage};

/// What the documents module needs to run.
pub struct Deps {
    pub db: PgPool,
    pub auth: Authenticator,
    pub storage: Arc<dyn FileStorage>,
    pub links: SigningLinks,
    pub events: DocumentEvents,
    pub worker: WorkerSignal,
    pub limiter: Arc<RateLimiter>,
}

/// Router state: each handler extracts the one service it calls.
#[derive(Clone, FromRef)]
struct HttpState {
    auth: Authenticator,
    library: Library,
    drafting: Drafting,
    lifecycle: Lifecycle,
    storage: Arc<dyn FileStorage>,
    limiter: Arc<RateLimiter>,
}

pub fn router(deps: Deps) -> Router {
    let state = HttpState {
        auth: deps.auth,
        library: Library::new(deps.db.clone(), deps.storage.clone(), deps.links.clone()),
        drafting: Drafting::new(deps.db.clone(), deps.links.clone()),
        lifecycle: Lifecycle::new(
            deps.db,
            deps.links,
            deps.events,
            deps.worker,
            deps.limiter.clone(),
        ),
        storage: deps.storage,
        limiter: deps.limiter,
    };
    Router::new()
        .route(
            "/documents",
            get(documents::list)
                .post(upload::create)
                .layer(DefaultBodyLimit::max(MAX_UPLOAD_BYTES + 1024 * 1024)),
        )
        .route(
            "/documents/{id}",
            get(documents::show)
                .patch(documents::update)
                .delete(documents::delete),
        )
        .route("/documents/{id}/send", post(documents::send))
        .route("/documents/{id}/void", post(documents::void))
        .route("/documents/{id}/file", get(documents::file))
        .route("/documents/{id}/signed_file", get(documents::signed_file))
        .route("/documents/{id}/audit_events", get(documents::audit_events))
        .route("/documents/{id}/recipients", post(recipients::create))
        .route(
            "/documents/{id}/recipients/{recipient_id}",
            patch(recipients::update).delete(recipients::delete),
        )
        .route(
            "/documents/{id}/recipients/{recipient_id}/remind",
            post(recipients::remind),
        )
        .route("/documents/{id}/fields", put(recipients::replace_fields))
        .with_state(state)
}
