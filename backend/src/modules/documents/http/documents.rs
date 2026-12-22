use std::sync::Arc;

use axum::{
    Json,
    extract::State,
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;

use crate::modules::accounts::AuthUser;
use crate::modules::audit::AuditEventJson;
use crate::modules::documents::{
    service::{Library, Lifecycle, ListRequest},
    status::DocumentStatus,
};
use crate::platform::{
    error::{AppError, AppResult},
    http::{
        client::ClientInfo,
        data,
        extract::{Path, Query},
        files::{content_disposition, pdf_response},
        input::JsonObject,
        no_content,
    },
    storage::FileStorage,
    validation::Errors,
};

const PER_PAGE_DEFAULT: i64 = 20;
const PER_PAGE_MAX: i64 = 100;

#[derive(Deserialize)]
pub struct ListQuery {
    status: Option<String>,
    q: Option<String>,
    scope: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

/// Trimmed, with blank treated as missing.
fn present(value: &Option<String>) -> Option<&str> {
    value.as_deref().map(str::trim).filter(|v| !v.is_empty())
}

impl ListQuery {
    fn parse(&self) -> AppResult<ListRequest> {
        let mut errors = Errors::new();
        let scope = present(&self.scope).unwrap_or("mine");
        if scope != "mine" && scope != "all" {
            errors.add("scope", "must be mine or all");
        }
        let status = present(&self.status).map(DocumentStatus::parse);
        if status == Some(None) {
            errors.add("status", "is not a valid status");
        }
        errors.into_result()?;
        // Numbers that make no sense fall back to something that does.
        let number = |v| present(v).and_then(|v| v.parse::<i64>().ok());
        Ok(ListRequest {
            everyone: scope == "all",
            status: status.flatten(),
            search: present(&self.q).map(str::to_string),
            page: number(&self.page).unwrap_or(1).max(1),
            per_page: number(&self.per_page).map_or(PER_PAGE_DEFAULT, |n| n.clamp(1, PER_PAGE_MAX)),
        })
    }
}

pub async fn list(
    State(library): State<Library>,
    user: AuthUser,
    Query(query): Query<ListQuery>,
) -> AppResult<Response> {
    let request = query.parse()?;
    let (page, per_page) = (request.page, request.per_page);
    let result = library.list(&user, request).await?;
    Ok(Json(json!({
        "data": result.items,
        "meta": {
            "page": page,
            "per_page": per_page,
            "total": result.total,
            "counts": result.counts,
        },
    }))
    .into_response())
}

pub async fn show(
    State(library): State<Library>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    Ok(data(library.show(&user, id).await?))
}

pub async fn update(
    State(library): State<Library>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    Ok(data(library.update(&user, id, &body).await?))
}

pub async fn delete(
    State(library): State<Library>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    library.delete(&user, id).await?;
    Ok(no_content())
}

pub async fn file(
    State(library): State<Library>,
    State(storage): State<Arc<dyn FileStorage>>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = library.find(&user, id).await?;
    let disposition = content_disposition("inline", &doc.file_name);
    pdf_response(&*storage, &doc.original_path, disposition).await
}

pub async fn signed_file(
    State(library): State<Library>,
    State(storage): State<Arc<dyn FileStorage>>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = library.find(&user, id).await?;
    let Some(path) = doc.signed_path.as_deref().filter(|_| doc.has_signed_file()) else {
        return Err(AppError::NotFound(
            "The signed PDF is not available yet".into(),
        ));
    };
    let disposition = content_disposition("attachment", &doc.signed_file_name());
    pdf_response(&*storage, path, disposition).await
}

pub async fn audit_events(
    State(library): State<Library>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let events = library.audit_trail(&user, id).await?;
    Ok(data(
        events.iter().map(AuditEventJson::from).collect::<Vec<_>>(),
    ))
}

pub async fn send(
    State(lifecycle): State<Lifecycle>,
    user: AuthUser,
    client: ClientInfo,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    Ok(data(lifecycle.send(&user, &client, id).await?))
}

pub async fn void(
    State(lifecycle): State<Lifecycle>,
    user: AuthUser,
    client: ClientInfo,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    Ok(data(lifecycle.void(&user, &client, id, &body).await?))
}
