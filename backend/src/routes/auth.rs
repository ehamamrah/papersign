use std::time::Duration;

use axum::{extract::State, response::Response};
use serde_json::json;

use super::{data, is_unique_violation, no_content};
use crate::{
    auth::{AuthUser, start_session},
    client::ClientInfo,
    crypto,
    error::{AppError, AppResult},
    models::{USER_COLUMNS, User, UserJson},
    platform::http::input::JsonObject,
    platform::validation::{Errors, opt_string, validate_email, validate_name, validate_password},
    state::AppState,
};

pub async fn login(
    State(state): State<AppState>,
    client: ClientInfo,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let ip = client.ip.clone().unwrap_or_else(|| "-".into());
    state
        .limiter
        .check(format!("login:ip:{ip}"), 10, Duration::from_secs(180))?;

    let mut errors = Errors::new();
    let email = opt_string(&body, "email", "email", &mut errors)
        .flatten()
        .map(|e| e.trim().to_lowercase())
        .unwrap_or_default();
    let password = opt_string(&body, "password", "password", &mut errors)
        .flatten()
        .unwrap_or_default();
    if !email.is_empty() {
        state.limiter.check(
            format!("login:email:{email}"),
            20,
            Duration::from_secs(3600),
        )?;
    }

    let user = sqlx::query_as::<_, User>(sql!(
        "SELECT {USER_COLUMNS} FROM users WHERE lower(email) = $1"
    ))
    .bind(&email)
    .fetch_optional(&state.db)
    .await?;

    // Verify against a dummy hash for unknown emails so timing doesn't reveal them.
    let hash = user
        .as_ref()
        .map(|u| u.password_hash.clone())
        .unwrap_or_else(|| crypto::dummy_hash().to_string());
    let valid = crypto::verify_password_async(password, hash).await;

    match user {
        Some(user) if valid => {
            let mut conn = state.db.acquire().await?;
            let token = start_session(&mut conn, user.id, &client).await?;
            Ok(data(
                json!({ "token": token, "user": UserJson::from(&user) }),
            ))
        }
        _ => Err(AppError::Unauthorized("Invalid email or password".into())),
    }
}

pub async fn logout(State(state): State<AppState>, user: AuthUser) -> AppResult<Response> {
    sqlx::query("DELETE FROM sessions WHERE id = $1")
        .bind(user.session_id)
        .execute(&state.db)
        .await?;
    Ok(no_content())
}

pub async fn me(user: AuthUser) -> Response {
    data(UserJson::from(&user.user))
}

/// Name, email and password of the current user. Changing email or password
/// requires `current_password`; a password change signs out other sessions.
pub async fn update_profile(
    State(state): State<AppState>,
    auth: AuthUser,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut errors = Errors::new();
    let user = &auth.user;

    let name = opt_string(&body, "name", "name", &mut errors)
        .map(|n| validate_name(n.as_deref(), &mut errors));
    let email = opt_string(&body, "email", "email", &mut errors)
        .map(|e| validate_email(e.as_deref(), &mut errors));
    let password = opt_string(&body, "password", "password", &mut errors).flatten();
    if let Some(p) = &password {
        validate_password(p, "password", &mut errors);
    }
    let current = opt_string(&body, "current_password", "current_password", &mut errors)
        .flatten()
        .unwrap_or_default();

    let changing_email = matches!(&email, Some(Some(e)) if *e != user.email.to_lowercase());
    let changing_password = password.is_some();
    if (changing_email || changing_password)
        && !crypto::verify_password_async(current, user.password_hash.clone()).await
    {
        errors.add("current_password", "is incorrect");
    }
    errors.into_result()?;

    let hash = match &password {
        Some(p) => Some(crypto::hash_password_async(p.clone()).await?),
        None => None,
    };

    let mut tx = state.db.begin().await?;
    let updated = sqlx::query_as::<_, User>(sql!(
        "UPDATE users SET name = COALESCE($2, name), email = COALESCE($3, email),
             password_hash = COALESCE($4, password_hash), updated_at = now()
         WHERE id = $1 RETURNING {USER_COLUMNS}"
    ))
    .bind(user.id)
    .bind(name.flatten())
    .bind(email.flatten())
    .bind(hash)
    .fetch_one(&mut *tx)
    .await;
    let updated = match updated {
        Ok(u) => u,
        Err(e) if is_unique_violation(&e) => {
            return Err(AppError::invalid("email", "has already been taken"));
        }
        Err(e) => return Err(e.into()),
    };
    if changing_password {
        sqlx::query("DELETE FROM sessions WHERE user_id = $1 AND id <> $2")
            .bind(user.id)
            .bind(auth.session_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(data(UserJson::from(&updated)))
}
