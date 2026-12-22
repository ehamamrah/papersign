//! Recipients and fields of a document.

use axum::{
    extract::{Path, State},
    response::Response,
};

use crate::modules::accounts::AuthUser;
use crate::modules::documents::service::{Drafting, Lifecycle};
use crate::platform::{
    error::AppResult,
    http::{client::ClientInfo, created, data, input::JsonObject, no_content},
};

pub async fn create(
    State(drafting): State<Drafting>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    Ok(created(drafting.add_recipient(&user, id, &body).await?))
}

pub async fn update(
    State(drafting): State<Drafting>,
    user: AuthUser,
    Path((id, recipient_id)): Path<(i64, i64)>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let recipient = drafting
        .update_recipient(&user, id, recipient_id, &body)
        .await?;
    Ok(data(recipient))
}

pub async fn delete(
    State(drafting): State<Drafting>,
    user: AuthUser,
    Path((id, recipient_id)): Path<(i64, i64)>,
) -> AppResult<Response> {
    drafting.remove_recipient(&user, id, recipient_id).await?;
    Ok(no_content())
}

pub async fn remind(
    State(lifecycle): State<Lifecycle>,
    user: AuthUser,
    client: ClientInfo,
    Path((id, recipient_id)): Path<(i64, i64)>,
) -> AppResult<Response> {
    let recipient = lifecycle.remind(&user, &client, id, recipient_id).await?;
    Ok(data(recipient))
}

pub async fn replace_fields(
    State(drafting): State<Drafting>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    Ok(data(drafting.replace_fields(&user, id, &body).await?))
}
