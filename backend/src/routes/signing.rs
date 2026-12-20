//! Public signing endpoints. The unguessable recipient token in the URL is the credential.

use std::time::Duration;

use axum::{
    extract::{Path, State},
    response::Response,
};
use serde_json::json;

use super::{
    data,
    documents::{content_disposition, pdf_response},
};
use crate::{
    client::ClientInfo,
    error::{AppError, AppResult},
    input::{Errors, JsonObject, opt_string},
    jobs::Job,
    models::{Document, Recipient},
    services::{
        audit::{self, Actor},
        documents, send,
        signing::{self, blocked_message, blocked_reason},
    },
    state::AppState,
};

fn rate_limit(state: &AppState, client: &ClientInfo, write: bool) -> AppResult<()> {
    let ip = client.ip.as_deref().unwrap_or("-");
    state
        .limiter
        .check(format!("sign:{ip}"), 120, Duration::from_secs(60))?;
    if write {
        state
            .limiter
            .check(format!("sign-write:{ip}"), 15, Duration::from_secs(60))?;
    }
    Ok(())
}

fn invalid_link() -> AppError {
    AppError::NotFound("This signing link is not valid".into())
}

async fn load(state: &AppState, token: &str) -> AppResult<(Recipient, Document)> {
    let mut conn = state.db.acquire().await?;
    signing::find_by_token(&mut conn, &state.config, token)
        .await?
        .ok_or_else(invalid_link)
}

/// Re-reads the recipient and locks its document for the rest of the transaction.
async fn lock(
    conn: &mut sqlx::PgConnection,
    recipient: &Recipient,
) -> AppResult<(Recipient, Document)> {
    let document = documents::lock(conn, recipient.document_id)
        .await?
        .ok_or_else(invalid_link)?;
    let recipient = documents::recipients(conn, document.id)
        .await?
        .into_iter()
        .find(|r| r.id == recipient.id)
        .ok_or_else(invalid_link)?;
    Ok((recipient, document))
}

pub async fn show(
    State(state): State<AppState>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    rate_limit(&state, &client, false)?;
    let (recipient, document) = load(&state, &token).await?;

    if blocked_reason(&recipient, &document).is_none() && recipient.status == "sent" {
        let mut tx = state.db.begin().await?;
        let (recipient, document) = lock(&mut tx, &recipient).await?;
        if blocked_reason(&recipient, &document).is_none() && recipient.status == "sent" {
            sqlx::query(
                "UPDATE recipients SET status = 'viewed', viewed_at = now(), updated_at = now()
                 WHERE id = $1",
            )
            .bind(recipient.id)
            .execute(&mut *tx)
            .await?;
            audit::log(
                &mut tx,
                audit::Event {
                    document_id: document.id,
                    action: "recipient_viewed",
                    actor: &Actor::recipient(&recipient),
                    recipient_id: None,
                    client: Some(&client),
                    metadata: json!({}),
                },
            )
            .await?;
        }
        tx.commit().await?;
    }

    let (recipient, document) = load(&state, &token).await?;
    let mut conn = state.db.acquire().await?;
    Ok(data(
        signing::session(&mut conn, &recipient, &document).await?,
    ))
}

pub async fn file(
    State(state): State<AppState>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    rate_limit(&state, &client, false)?;
    let (_, document) = load(&state, &token).await?;
    if document.status == "voided" {
        return Err(AppError::not_found());
    }
    let bytes = state.storage.read(&document.original_path).await?;
    Ok(pdf_response(
        bytes,
        content_disposition("inline", &document.file_name),
    ))
}

pub async fn signed_file(
    State(state): State<AppState>,
    client: ClientInfo,
    Path(token): Path<String>,
) -> AppResult<Response> {
    rate_limit(&state, &client, false)?;
    let (_, document) = load(&state, &token).await?;
    let path = match document.signed_path.as_deref() {
        Some(path) if document.status == "completed" && document.has_signed_file() => path,
        _ => {
            return Err(AppError::NotFound(
                "The signed PDF is not available yet".into(),
            ));
        }
    };
    let bytes = state.storage.read(path).await?;
    Ok(pdf_response(
        bytes,
        content_disposition("attachment", &document.signed_file_name()),
    ))
}

pub async fn complete(
    State(state): State<AppState>,
    client: ClientInfo,
    Path(token): Path<String>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    rate_limit(&state, &client, true)?;
    let (recipient, document) = load(&state, &token).await?;
    if let Some(reason) = blocked_reason(&recipient, &document) {
        return Err(AppError::invalid_state(blocked_message(reason)));
    }

    // Fields are frozen once a document is sent, so validate before locking.
    let own_fields = {
        let mut conn = state.db.acquire().await?;
        signing::recipient_fields(&mut conn, recipient.id).await?
    };
    let values =
        tokio::task::spawn_blocking(move || signing::validate_submission(&body, &own_fields))
            .await
            .map_err(anyhow::Error::from)?
            .map_err(|details| {
                AppError::validation_msg("Please complete all required fields", details)
            })?;

    // The document row lock serializes signers finishing at the same moment, so
    // exactly one of them sees "everyone has signed" and completes the document.
    let mut tx = state.db.begin().await?;
    let (recipient, document) = lock(&mut tx, &recipient).await?;
    if let Some(reason) = blocked_reason(&recipient, &document) {
        return Err(AppError::invalid_state(blocked_message(reason)));
    }

    for (field_id, value) in &values {
        sqlx::query(
            "UPDATE fields SET value = $2, updated_at = now() WHERE id = $1 AND recipient_id = $3",
        )
        .bind(field_id)
        .bind(value)
        .bind(recipient.id)
        .execute(&mut *tx)
        .await?;
    }
    sqlx::query(
        "UPDATE recipients SET status = 'signed', signed_at = now(), signed_ip = $2,
             signed_user_agent = $3, updated_at = now()
         WHERE id = $1",
    )
    .bind(recipient.id)
    .bind(&client.ip)
    .bind(&client.user_agent)
    .execute(&mut *tx)
    .await?;
    audit::log(
        &mut tx,
        audit::Event {
            document_id: document.id,
            action: "recipient_signed",
            actor: &Actor::recipient(&recipient),
            recipient_id: None,
            client: Some(&client),
            metadata: json!({
                "fields_completed": values.iter().filter(|(_, v)| v.is_some()).count(),
            }),
        },
    )
    .await?;

    let recipients = documents::recipients(&mut tx, document.id).await?;
    if recipients.iter().all(Recipient::is_signed) {
        sqlx::query(
            "UPDATE documents SET status = 'completed', completed_at = now(), updated_at = now()
             WHERE id = $1",
        )
        .bind(document.id)
        .execute(&mut *tx)
        .await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: document.id,
                action: "document_completed",
                actor: &Actor::recipient(&recipient),
                recipient_id: None,
                client: Some(&client),
                metadata: json!({ "recipient_count": recipients.len() }),
            },
        )
        .await?;
        state
            .jobs
            .enqueue(
                &mut tx,
                &Job::FinalizeDocument {
                    document_id: document.id,
                },
            )
            .await?;
    } else if document.sequential_signing {
        // The next group is notified by PaperSign, not on behalf of this signer.
        send::notify_next_group(&mut tx, &state.jobs, &document).await?;
    } else {
        sqlx::query("UPDATE documents SET updated_at = now() WHERE id = $1")
            .bind(document.id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    state.jobs.wake();

    let (recipient, document) = load(&state, &token).await?;
    let mut conn = state.db.acquire().await?;
    Ok(data(
        signing::session(&mut conn, &recipient, &document).await?,
    ))
}

/// The recipient refuses to sign: the whole document is declined and the owner told.
pub async fn decline(
    State(state): State<AppState>,
    client: ClientInfo,
    Path(token): Path<String>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    rate_limit(&state, &client, true)?;
    let (recipient, _) = load(&state, &token).await?;

    let mut tx = state.db.begin().await?;
    let (recipient, document) = lock(&mut tx, &recipient).await?;
    if blocked_reason(&recipient, &document).is_some() {
        return Err(AppError::invalid_state(
            "This document can no longer be declined",
        ));
    }
    let mut errors = Errors::new();
    let reason = opt_string(&body, "reason", "reason", &mut errors)
        .flatten()
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    if reason.as_ref().is_some_and(|r| r.chars().count() > 500) {
        errors.add("reason", "is too long (maximum is 500 characters)");
    }
    errors.into_result()?;

    sqlx::query(
        "UPDATE recipients SET status = 'declined', declined_at = now(), decline_reason = $2,
             updated_at = now() WHERE id = $1",
    )
    .bind(recipient.id)
    .bind(&reason)
    .execute(&mut *tx)
    .await?;
    sqlx::query("UPDATE documents SET status = 'declined', updated_at = now() WHERE id = $1")
        .bind(document.id)
        .execute(&mut *tx)
        .await?;
    let mut metadata = json!({});
    if let Some(r) = &reason {
        metadata["reason"] = json!(r);
    }
    audit::log(
        &mut tx,
        audit::Event {
            document_id: document.id,
            action: "recipient_declined",
            actor: &Actor::recipient(&recipient),
            recipient_id: None,
            client: Some(&client),
            metadata,
        },
    )
    .await?;
    state
        .jobs
        .enqueue(
            &mut tx,
            &Job::RecipientDeclined {
                recipient_id: recipient.id,
            },
        )
        .await?;
    tx.commit().await?;
    state.jobs.wake();

    let (recipient, document) = load(&state, &token).await?;
    let mut conn = state.db.acquire().await?;
    Ok(data(
        signing::session(&mut conn, &recipient, &document).await?,
    ))
}
