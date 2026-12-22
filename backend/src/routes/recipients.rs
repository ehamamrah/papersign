use axum::{
    extract::{Path, State},
    response::Response,
};
use serde_json::{Map, Value, json};
use sqlx::PgConnection;

use super::{created, data, is_unique_violation, no_content};
use crate::{
    auth::AuthUser,
    client::ClientInfo,
    crypto,
    error::{AppError, AppResult},
    jobs::Job,
    models::{Document, RECIPIENT_COLUMNS, Recipient, RecipientJson},
    platform::http::input::JsonObject,
    platform::validation::{Errors, as_i64, opt_string, validate_email, validate_name},
    services::{
        audit::{self, Actor},
        documents,
    },
    state::AppState,
};

fn ensure_draft(doc: &Document) -> AppResult<()> {
    if doc.status != "draft" {
        return Err(AppError::invalid_state(
            "Recipients can only be changed while the document is a draft",
        ));
    }
    Ok(())
}

fn signing_order(body: &Map<String, Value>, errors: &mut Errors) -> Option<i32> {
    match body.get("signing_order") {
        None => None,
        Some(Value::Null) => Some(1),
        Some(v) => match as_i64(v) {
            Some(n) if (1..=100).contains(&n) => Some(n as i32),
            Some(_) => {
                errors.add("signing_order", "must be between 1 and 100");
                None
            }
            None => {
                errors.add("signing_order", "must be an integer");
                None
            }
        },
    }
}

fn duplicate_email(err: &sqlx::Error) -> Option<AppError> {
    is_unique_violation(err)
        .then(|| AppError::invalid("email", "is already a recipient of this document"))
}

async fn find_recipient(
    conn: &mut PgConnection,
    document_id: i64,
    recipient_id: i64,
) -> AppResult<Recipient> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {RECIPIENT_COLUMNS} FROM recipients WHERE id = $1 AND document_id = $2"
    ))
    .bind(recipient_id)
    .bind(document_id)
    .fetch_optional(conn)
    .await?
    .ok_or_else(AppError::not_found)
}

async fn touch(conn: &mut PgConnection, document_id: i64) -> sqlx::Result<()> {
    sqlx::query("UPDATE documents SET updated_at = now() WHERE id = $1")
        .bind(document_id)
        .execute(conn)
        .await
        .map(|_| ())
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    ensure_draft(&doc)?;

    let mut errors = Errors::new();
    let name = opt_string(&body, "name", "name", &mut errors).flatten();
    let email = opt_string(&body, "email", "email", &mut errors).flatten();
    let name = validate_name(name.as_deref(), &mut errors);
    let email = validate_email(email.as_deref(), &mut errors);
    let order = signing_order(&body, &mut errors).unwrap_or(1);
    errors.into_result()?;

    // The id is part of the signing token, so reserve it before inserting.
    let recipient_id: i64 = sqlx::query_scalar("SELECT nextval('recipients_id_seq')")
        .fetch_one(&mut *tx)
        .await?;
    let salt = crypto::random_bytes::<32>().to_vec();
    let token = crypto::signing_token(&state.config.secret_key, recipient_id, &salt);
    let recipient = sqlx::query_as::<_, Recipient>(sql!(
        "INSERT INTO recipients (id, document_id, name, email, signing_order, token_salt, token_digest)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING {RECIPIENT_COLUMNS}"
    ))
    .bind(recipient_id)
    .bind(doc.id)
    .bind(name)
    .bind(email)
    .bind(order)
    .bind(&salt)
    .bind(crypto::sha256(token.as_bytes()).to_vec())
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| duplicate_email(&e).unwrap_or_else(|| e.into()))?;
    touch(&mut tx, doc.id).await?;
    tx.commit().await?;
    Ok(created(RecipientJson::new(&recipient, &state.config)))
}

pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    Path((id, recipient_id)): Path<(i64, i64)>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    let recipient = find_recipient(&mut tx, doc.id, recipient_id).await?;
    ensure_draft(&doc)?;

    let mut errors = Errors::new();
    let name = opt_string(&body, "name", "name", &mut errors)
        .map(|n| validate_name(n.as_deref(), &mut errors));
    let email = opt_string(&body, "email", "email", &mut errors)
        .map(|e| validate_email(e.as_deref(), &mut errors));
    let order = signing_order(&body, &mut errors);
    errors.into_result()?;

    let updated = sqlx::query_as::<_, Recipient>(sql!(
        "UPDATE recipients SET name = COALESCE($2, name), email = COALESCE($3, email),
             signing_order = COALESCE($4, signing_order), updated_at = now()
         WHERE id = $1 RETURNING {RECIPIENT_COLUMNS}"
    ))
    .bind(recipient.id)
    .bind(name.flatten())
    .bind(email.flatten())
    .bind(order)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| duplicate_email(&e).unwrap_or_else(|| e.into()))?;
    touch(&mut tx, doc.id).await?;
    tx.commit().await?;
    Ok(data(RecipientJson::new(&updated, &state.config)))
}

/// Removes a recipient from a draft; their fields go with them (FK cascade).
pub async fn destroy(
    State(state): State<AppState>,
    user: AuthUser,
    Path((id, recipient_id)): Path<(i64, i64)>,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    let recipient = find_recipient(&mut tx, doc.id, recipient_id).await?;
    ensure_draft(&doc)?;
    sqlx::query("DELETE FROM recipients WHERE id = $1")
        .bind(recipient.id)
        .execute(&mut *tx)
        .await?;
    touch(&mut tx, doc.id).await?;
    tx.commit().await?;
    Ok(no_content())
}

/// Re-sends the signing email to a recipient who hasn't signed yet.
pub async fn remind(
    State(state): State<AppState>,
    user: AuthUser,
    client: ClientInfo,
    Path((id, recipient_id)): Path<(i64, i64)>,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    let recipient = find_recipient(&mut tx, doc.id, recipient_id).await?;
    if doc.status != "sent" {
        return Err(AppError::invalid_state(
            "Reminders can only be sent for documents out for signature",
        ));
    }
    if !recipient.awaiting_signature() {
        return Err(AppError::invalid_state(
            "This recipient is not waiting to sign",
        ));
    }
    // Every reminder is an email to an address the sender typed in: cap them so
    // the instance can't be used to flood someone's inbox.
    state.limiter.check(
        format!("remind:{}", recipient.id),
        3,
        std::time::Duration::from_secs(3600),
    )?;
    state
        .jobs
        .enqueue(
            &mut tx,
            &Job::SigningRequest {
                recipient_id: recipient.id,
                reminder: true,
            },
        )
        .await?;
    audit::log(
        &mut tx,
        audit::Event {
            document_id: doc.id,
            action: "reminder_sent",
            actor: &Actor::user(&user),
            recipient_id: Some(recipient.id),
            client: Some(&client),
            metadata: json!({ "recipient_name": recipient.name, "recipient_email": recipient.email }),
        },
    )
    .await?;
    tx.commit().await?;
    state.jobs.wake();
    Ok(data(RecipientJson::new(&recipient, &state.config)))
}
