//! Team management (admin only).

use axum::{
    extract::{Path, State},
    response::Response,
};

use super::{created, data, is_unique_violation, no_content};
use crate::{
    auth::AdminUser,
    crypto,
    error::{AppError, AppResult},
    input::{
        Errors, JsonObject, opt_bool, opt_string, validate_email, validate_name, validate_password,
    },
    jobs::Job,
    models::{USER_COLUMNS, User, UserJson},
    state::AppState,
};

fn validate_role(value: Option<Option<String>>, errors: &mut Errors) -> Option<String> {
    match value {
        None => None,
        Some(Some(role)) if role == "admin" || role == "member" => Some(role),
        Some(_) => {
            errors.add("role", "must be admin or member");
            None
        }
    }
}

fn taken(err: &sqlx::Error) -> Option<AppError> {
    is_unique_violation(err).then(|| AppError::invalid("email", "has already been taken"))
}

pub async fn index(State(state): State<AppState>, _admin: AdminUser) -> AppResult<Response> {
    let users = sqlx::query_as::<_, User>(sql!(
        "SELECT {USER_COLUMNS} FROM users ORDER BY created_at, id"
    ))
    .fetch_all(&state.db)
    .await?;
    Ok(data(users.iter().map(UserJson::from).collect::<Vec<_>>()))
}

pub async fn create(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut errors = Errors::new();
    let name = opt_string(&body, "name", "name", &mut errors).flatten();
    let email = opt_string(&body, "email", "email", &mut errors).flatten();
    let password = opt_string(&body, "password", "password", &mut errors)
        .flatten()
        .unwrap_or_default();
    let name = validate_name(name.as_deref(), &mut errors);
    let email = validate_email(email.as_deref(), &mut errors);
    validate_password(&password, "password", &mut errors);
    let role = match opt_string(&body, "role", "role", &mut errors) {
        None | Some(None) => {
            errors.add("role", "must be admin or member");
            None
        }
        r => validate_role(r, &mut errors),
    };
    let welcome = opt_bool(
        &body,
        "send_welcome_email",
        "send_welcome_email",
        &mut errors,
    )
    .unwrap_or(false);
    errors.into_result()?;

    let hash = crypto::hash_password_async(password).await?;
    let mut tx = state.db.begin().await?;
    let user = sqlx::query_as::<_, User>(sql!(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
         RETURNING {USER_COLUMNS}"
    ))
    .bind(name)
    .bind(email)
    .bind(hash)
    .bind(role)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| taken(&e).unwrap_or_else(|| e.into()))?;

    if welcome {
        state
            .jobs
            .enqueue(
                &mut tx,
                &Job::Welcome {
                    user_id: user.id,
                    invited_by_name: admin.name.clone(),
                    invited_by_email: admin.email.clone(),
                },
            )
            .await?;
    }
    tx.commit().await?;
    state.jobs.wake();
    Ok(created(UserJson::from(&user)))
}

pub async fn update(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let target = sqlx::query_as::<_, User>(sql!("SELECT {USER_COLUMNS} FROM users WHERE id = $1"))
        .bind(id)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(AppError::not_found)?;

    let mut errors = Errors::new();
    let name = opt_string(&body, "name", "name", &mut errors)
        .map(|n| validate_name(n.as_deref(), &mut errors));
    let email = opt_string(&body, "email", "email", &mut errors)
        .map(|e| validate_email(e.as_deref(), &mut errors));
    let password = opt_string(&body, "password", "password", &mut errors)
        .flatten()
        .filter(|p| !p.is_empty());
    if let Some(p) = &password {
        validate_password(p, "password", &mut errors);
    }
    let role = validate_role(opt_string(&body, "role", "role", &mut errors), &mut errors);

    if target.id == admin.id && role.as_deref().is_some_and(|r| r != "admin") {
        return Err(AppError::forbidden("You cannot remove your own admin role"));
    }
    errors.into_result()?;

    let hash = match &password {
        Some(p) => Some(crypto::hash_password_async(p.clone()).await?),
        None => None,
    };

    let mut tx = state.db.begin().await?;
    let user = sqlx::query_as::<_, User>(sql!(
        "UPDATE users SET name = COALESCE($2, name), email = COALESCE($3, email),
             password_hash = COALESCE($4, password_hash), role = COALESCE($5, role),
             updated_at = now()
         WHERE id = $1 RETURNING {USER_COLUMNS}"
    ))
    .bind(id)
    .bind(name.flatten())
    .bind(email.flatten())
    .bind(hash.as_ref())
    .bind(role)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| taken(&e).unwrap_or_else(|| e.into()))?;

    // A password reset by an admin signs the user out everywhere.
    if hash.is_some() && target.id != admin.id {
        sqlx::query("DELETE FROM sessions WHERE user_id = $1")
            .bind(id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(data(UserJson::from(&user)))
}

/// Deletes a member; their documents are kept and reassigned to the deleting admin.
pub async fn destroy(
    State(state): State<AppState>,
    AdminUser(admin): AdminUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let exists: Option<i64> = sqlx::query_scalar("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    if exists.is_none() {
        return Err(AppError::not_found());
    }
    if id == admin.id {
        return Err(AppError::forbidden("You cannot delete your own account"));
    }
    sqlx::query("UPDATE documents SET owner_id = $2, updated_at = now() WHERE owner_id = $1")
        .bind(id)
        .bind(admin.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    tracing::info!(user_id = id, by = admin.id, "user deleted");
    Ok(no_content())
}
