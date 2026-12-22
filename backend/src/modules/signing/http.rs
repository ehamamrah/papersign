//! `/sign/{token}`: no login, the token is the credential.

use std::{sync::Arc, time::Duration};

use axum::{
    Router,
    extract::{DefaultBodyLimit, FromRef, State},
    response::Response,
    routing::{get, post},
};
use sqlx::PgPool;

use super::service::Signing;
use crate::modules::documents::{DocumentStatus, SigningDesk};
use crate::platform::{
    error::{AppError, AppResult},
    http::{
        client::ClientInfo,
        data,
        extract::Path,
        files::{content_disposition, pdf_response},
        input::JsonObject,
    },
    jobs::WorkerSignal,
    ratelimit::RateLimiter,
    storage::FileStorage,
};

/// What the signing module needs to run.
pub struct Deps {
    pub db: PgPool,
    pub desk: SigningDesk,
    pub storage: Arc<dyn FileStorage>,
    pub worker: WorkerSignal,
    pub limiter: Arc<RateLimiter>,
}

#[derive(Clone, FromRef)]
struct HttpState {
    signing: Signing,
    storage: Arc<dyn FileStorage>,
    limits: Limits,
}

pub fn router(deps: Deps) -> Router {
    Router::new()
        .route("/sign/{token}", get(show))
        .route("/sign/{token}/file", get(file))
        .route("/sign/{token}/signed_file", get(signed_file))
        .route(
            "/sign/{token}/complete",
            post(complete).layer(DefaultBodyLimit::max(16 * 1024 * 1024)),
        )
        .route("/sign/{token}/decline", post(decline))
        .with_state(HttpState {
            signing: Signing::new(deps.db, deps.desk, deps.worker),
            storage: deps.storage,
            limits: Limits(deps.limiter),
        })
}

/// Rate limits per IP address, for everything and more tightly for writes.
#[derive(Clone)]
struct Limits(Arc<RateLimiter>);

impl Limits {
    fn read(&self, client: &ClientInfo) -> AppResult<()> {
        let ip = client.ip.as_deref().unwrap_or("-");
        self.0
            .check(format!("sign:{ip}"), 120, Duration::from_secs(60))
    }

    fn write(&self, client: &ClientInfo) -> AppResult<()> {
        self.read(client)?;
        let ip = client.ip.as_deref().unwrap_or("-");
        self.0
            .check(format!("sign-write:{ip}"), 15, Duration::from_secs(60))
    }
}

async fn show(
    State(signing): State<Signing>,
    State(limits): State<Limits>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    limits.read(&client)?;
    Ok(data(signing.open(&token, &client).await?))
}

async fn file(
    State(signing): State<Signing>,
    State(limits): State<Limits>,
    State(storage): State<Arc<dyn FileStorage>>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    limits.read(&client)?;
    let (_, document) = signing.find(&token).await?;
    if document.status == DocumentStatus::Voided {
        return Err(AppError::not_found());
    }
    let disposition = content_disposition("inline", &document.file_name);
    pdf_response(&*storage, &document.original_path, disposition).await
}

async fn signed_file(
    State(signing): State<Signing>,
    State(limits): State<Limits>,
    State(storage): State<Arc<dyn FileStorage>>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    limits.read(&client)?;
    let (_, document) = signing.find(&token).await?;
    let completed = document.status == DocumentStatus::Completed && document.has_signed_file();
    let Some(path) = document.signed_path.as_deref().filter(|_| completed) else {
        return Err(AppError::NotFound(
            "The signed PDF is not available yet".into(),
        ));
    };
    let disposition = content_disposition("attachment", &document.signed_file_name());
    pdf_response(&*storage, path, disposition).await
}

async fn complete(
    State(signing): State<Signing>,
    State(limits): State<Limits>,
    client: ClientInfo,
    Path(token): Path<String>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    limits.write(&client)?;
    Ok(data(signing.complete(&token, &client, body).await?))
}

async fn decline(
    State(signing): State<Signing>,
    State(limits): State<Limits>,
    client: ClientInfo,
    Path(token): Path<String>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    limits.write(&client)?;
    Ok(data(signing.decline(&token, &client, &body).await?))
}
