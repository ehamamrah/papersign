//! First-run setup: creates the first admin while the instance has no users.

use std::time::Duration;

use axum::{extract::State, response::Response};
use serde_json::json;

use super::{created, data};
use crate::{
    auth::start_session,
    client::ClientInfo,
    crypto,
    error::{AppError, AppResult},
    models::{USER_COLUMNS, User, UserJson},
    platform::http::input::JsonObject,
    platform::validation::{Errors, opt_string, validate_email, validate_name, validate_password},
    state::AppState,
};

pub async fn show(State(state): State<AppState>) -> AppResult<Response> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(&state.db)
        .await?;
    Ok(data(json!({ "needs_setup": !exists })))
}

pub async fn create(
    State(state): State<AppState>,
    client: ClientInfo,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    state.limiter.check(
        format!("setup:{}", client.ip.as_deref().unwrap_or("-")),
        10,
        Duration::from_secs(60),
    )?;

    let mut errors = Errors::new();
    let name = opt_string(&body, "name", "name", &mut errors).flatten();
    let email = opt_string(&body, "email", "email", &mut errors).flatten();
    let password = opt_string(&body, "password", "password", &mut errors)
        .flatten()
        .unwrap_or_default();
    let name = validate_name(name.as_deref(), &mut errors);
    let email = validate_email(email.as_deref(), &mut errors);
    validate_password(&password, "password", &mut errors);

    // Cheap rejection once the instance is set up: no lock and no password hashing
    // for an unauthenticated caller.
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(&state.db)
        .await?;
    if exists {
        return Err(AppError::forbidden("Setup has already been completed"));
    }
    errors.into_result()?;
    let (name, email) = (name.unwrap_or_default(), email.unwrap_or_default());
    // Hash before taking the lock so it is held for milliseconds, not the
    // duration of an Argon2 run.
    let hash = crypto::hash_password_async(password).await?;

    let mut tx = state.db.begin().await?;
    // Serialize concurrent setup attempts so only one admin can ever be created.
    // A transaction-scoped advisory lock does this without blocking writes to
    // `users` the way `LOCK TABLE … EXCLUSIVE` did.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext('papersign:setup'))")
        .execute(&mut *tx)
        .await?;
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(&mut *tx)
        .await?;
    if exists {
        return Err(AppError::forbidden("Setup has already been completed"));
    }

    let user = sqlx::query_as::<_, User>(sql!(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')
         RETURNING {USER_COLUMNS}"
    ))
    .bind(&name)
    .bind(&email)
    .bind(&hash)
    .fetch_one(&mut *tx)
    .await?;
    let token = start_session(&mut tx, user.id, &client).await?;
    tx.commit().await?;

    tracing::info!(user_id = user.id, "first admin created");
    Ok(created(
        json!({ "token": token, "user": UserJson::from(&user) }),
    ))
}
