//! Bearer-token sessions and the `AuthUser` / `AdminUser` extractors.

use std::sync::LazyLock;

use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts},
};
use sqlx::{FromRow, PgConnection};
use time::{Duration, OffsetDateTime};

use crate::{
    client::ClientInfo,
    crypto,
    error::AppError,
    models::{USER_COLUMNS, User},
    state::AppState,
};

const SESSION_LIFETIME: Duration = Duration::days(30);
const TOUCH_INTERVAL: Duration = Duration::minutes(5);

/// Creates a session and returns its bearer token (only the digest is stored).
pub async fn start_session(
    conn: &mut PgConnection,
    user_id: i64,
    client: &ClientInfo,
) -> Result<String, AppError> {
    let token = crypto::random_token();
    sqlx::query(
        "INSERT INTO sessions (user_id, token_digest, expires_at, ip, user_agent)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(user_id)
    .bind(crypto::sha256(token.as_bytes()).to_vec())
    .bind(OffsetDateTime::now_utc() + SESSION_LIFETIME)
    .bind(&client.ip)
    .bind(&client.user_agent)
    .execute(conn)
    .await?;
    Ok(token)
}

/// The authenticated caller.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user: User,
    pub session_id: i64,
}

impl std::ops::Deref for AuthUser {
    type Target = User;
    fn deref(&self) -> &User {
        &self.user
    }
}

#[derive(FromRow)]
struct SessionRow {
    session_id: i64,
    last_used_at: OffsetDateTime,
    #[sqlx(flatten)]
    user: User,
}

fn bearer_token(parts: &Parts) -> Option<&str> {
    let value = parts.headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let (scheme, token) = value.trim().split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    let token = token.trim();
    (!token.is_empty() && token.len() <= 256).then_some(token)
}

impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let token = bearer_token(parts).ok_or_else(AppError::unauthorized)?;
        let digest = crypto::sha256(token.as_bytes()).to_vec();
        // Built once: this runs on every authenticated request.
        static QUERY: LazyLock<String> = LazyLock::new(|| {
            let user_cols = USER_COLUMNS
                .split(", ")
                .map(|c| format!("u.{c}"))
                .collect::<Vec<_>>()
                .join(", ");
            format!(
                "SELECT s.id AS session_id, s.last_used_at, {user_cols}
                 FROM sessions s JOIN users u ON u.id = s.user_id
                 WHERE s.token_digest = $1 AND s.expires_at > now()"
            )
        });
        let row = sqlx::query_as::<_, SessionRow>(sqlx::AssertSqlSafe(QUERY.as_str()))
            .bind(&digest)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(AppError::unauthorized)?;

        if OffsetDateTime::now_utc() - row.last_used_at > TOUCH_INTERVAL {
            sqlx::query("UPDATE sessions SET last_used_at = now() WHERE id = $1")
                .bind(row.session_id)
                .execute(&state.db)
                .await?;
        }

        Ok(Self {
            user: row.user,
            session_id: row.session_id,
        })
    }
}

/// An authenticated administrator; members get 403.
pub struct AdminUser(pub AuthUser);

impl FromRequestParts<AppState> for AdminUser {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let user = AuthUser::from_request_parts(parts, state).await?;
        if !user.is_admin() {
            return Err(AppError::forbidden("Only administrators can do that"));
        }
        Ok(Self(user))
    }
}
