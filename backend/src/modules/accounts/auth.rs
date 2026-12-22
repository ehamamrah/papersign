//! Bearer-token sessions and the `AuthUser` / `AdminUser` extractors.
//!
//! The extractors work with any router state that can hand out an
//! `Authenticator` (`FromRef`), so other modules don't need the rest of accounts.

use axum::{
    extract::{FromRef, FromRequestParts},
    http::{header, request::Parts},
};
use sqlx::{PgConnection, PgPool};
use time::{Duration, OffsetDateTime};

use super::{domain::User, repo};
use crate::platform::{crypto, error::AppError, http::client::ClientInfo};

const SESSION_LIFETIME: Duration = Duration::days(30);
const TOUCH_INTERVAL: Duration = Duration::minutes(5);

/// Creates a session and returns its bearer token (only the digest is stored).
pub(super) async fn start_session(
    conn: &mut PgConnection,
    user_id: i64,
    client: &ClientInfo,
) -> Result<String, AppError> {
    let token = crypto::random_token();
    repo::insert_session(
        conn,
        user_id,
        &crypto::sha256(token.as_bytes()),
        OffsetDateTime::now_utc() + SESSION_LIFETIME,
        client,
    )
    .await?;
    Ok(token)
}

/// Turns bearer tokens into users.
#[derive(Clone)]
pub struct Authenticator {
    db: PgPool,
}

impl Authenticator {
    pub fn new(db: PgPool) -> Self {
        Self { db }
    }

    async fn authenticate(&self, token: &str) -> Result<AuthUser, AppError> {
        let session = repo::find_session(&self.db, &crypto::sha256(token.as_bytes()))
            .await?
            .ok_or_else(AppError::unauthorized)?;
        if OffsetDateTime::now_utc() - session.last_used_at > TOUCH_INTERVAL {
            repo::touch_session(&self.db, session.session_id).await?;
        }
        Ok(AuthUser {
            user: session.user,
            session_id: session.session_id,
        })
    }
}

/// The authenticated caller.
#[derive(Debug, Clone)]
pub struct AuthUser {
    pub user: User,
    pub(super) session_id: i64,
}

impl std::ops::Deref for AuthUser {
    type Target = User;
    fn deref(&self) -> &User {
        &self.user
    }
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

impl<S> FromRequestParts<S> for AuthUser
where
    Authenticator: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        let token = bearer_token(parts).ok_or_else(AppError::unauthorized)?;
        Authenticator::from_ref(state).authenticate(token).await
    }
}

/// An authenticated administrator; members get 403.
pub(super) struct AdminUser(pub AuthUser);

impl<S> FromRequestParts<S> for AdminUser
where
    Authenticator: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, AppError> {
        let user = AuthUser::from_request_parts(parts, state).await?;
        if !user.is_admin() {
            return Err(AppError::forbidden("Only administrators can do that"));
        }
        Ok(Self(user))
    }
}
