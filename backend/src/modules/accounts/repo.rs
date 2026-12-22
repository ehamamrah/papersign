//! All SQL on `users` and `sessions`.

use std::sync::LazyLock;

use sqlx::{FromRow, PgConnection, PgExecutor};
use time::OffsetDateTime;

use super::domain::{User, UserRef};
use crate::platform::http::client::ClientInfo;

const COLUMNS: &str = "id, name, email, password_hash, role, created_at";

// ----------------------------------------------------------------- users

pub(super) async fn any_user(db: impl PgExecutor<'_>) -> sqlx::Result<bool> {
    sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM users)")
        .fetch_one(db)
        .await
}

/// Serializes concurrent setup attempts so only one admin can ever be created.
/// A transaction-scoped advisory lock does this without blocking writes to
/// `users` the way `LOCK TABLE … EXCLUSIVE` did.
pub(super) async fn lock_setup(conn: &mut PgConnection) -> sqlx::Result<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext('papersign:setup'))")
        .execute(conn)
        .await
        .map(|_| ())
}

pub async fn find_user(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Option<User>> {
    sqlx::query_as::<_, User>(sql!("SELECT {COLUMNS} FROM users WHERE id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await
}

/// A user that must exist, e.g. the owner of a document.
pub async fn get_user(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<User> {
    find_user(db, id).await?.ok_or(sqlx::Error::RowNotFound)
}

/// Several users in one query, in no particular order.
pub async fn user_refs(db: impl PgExecutor<'_>, ids: &[i64]) -> sqlx::Result<Vec<UserRef>> {
    sqlx::query_as::<_, UserRef>("SELECT id, name, email FROM users WHERE id = ANY($1)")
        .bind(ids)
        .fetch_all(db)
        .await
}

/// `email` must be lower-cased already.
pub(super) async fn find_by_email(
    db: impl PgExecutor<'_>,
    email: &str,
) -> sqlx::Result<Option<User>> {
    sqlx::query_as::<_, User>(sql!("SELECT {COLUMNS} FROM users WHERE lower(email) = $1"))
        .bind(email)
        .fetch_optional(db)
        .await
}

pub(super) async fn list(db: impl PgExecutor<'_>) -> sqlx::Result<Vec<User>> {
    sqlx::query_as::<_, User>(sql!("SELECT {COLUMNS} FROM users ORDER BY created_at, id"))
        .fetch_all(db)
        .await
}

pub(super) async fn insert(
    db: impl PgExecutor<'_>,
    name: &str,
    email: &str,
    password_hash: &str,
    role: &str,
) -> sqlx::Result<User> {
    sqlx::query_as::<_, User>(sql!(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
         RETURNING {COLUMNS}"
    ))
    .bind(name)
    .bind(email)
    .bind(password_hash)
    .bind(role)
    .fetch_one(db)
    .await
}

/// Attributes left at `None` keep their value.
#[derive(Default)]
pub(super) struct Changes {
    pub name: Option<String>,
    pub email: Option<String>,
    pub password_hash: Option<String>,
    pub role: Option<String>,
}

pub(super) async fn update(
    db: impl PgExecutor<'_>,
    id: i64,
    changes: &Changes,
) -> sqlx::Result<User> {
    sqlx::query_as::<_, User>(sql!(
        "UPDATE users SET name = COALESCE($2, name), email = COALESCE($3, email),
             password_hash = COALESCE($4, password_hash), role = COALESCE($5, role),
             updated_at = now()
         WHERE id = $1 RETURNING {COLUMNS}"
    ))
    .bind(id)
    .bind(&changes.name)
    .bind(&changes.email)
    .bind(&changes.password_hash)
    .bind(&changes.role)
    .fetch_one(db)
    .await
}

/// Locks every admin row for the rest of the transaction and returns their ids.
///
/// Role changes and deletions that could remove an administrator take this lock
/// first, so they run one at a time: without it, two admins demoting (or
/// deleting) each other at the same moment would both pass the "another admin
/// remains" check and leave the instance with no administrator at all.
pub(super) async fn lock_admins(conn: &mut PgConnection) -> sqlx::Result<Vec<i64>> {
    sqlx::query_scalar("SELECT id FROM users WHERE role = 'admin' ORDER BY id FOR UPDATE")
        .fetch_all(conn)
        .await
}

/// Locks a user's row; `false` when there is no such user.
pub(super) async fn lock(conn: &mut PgConnection, id: i64) -> sqlx::Result<bool> {
    sqlx::query_scalar::<_, i64>("SELECT id FROM users WHERE id = $1 FOR UPDATE")
        .bind(id)
        .fetch_optional(conn)
        .await
        .map(|id| id.is_some())
}

pub(super) async fn delete(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

// -------------------------------------------------------------- sessions

#[derive(FromRow)]
pub(super) struct SessionRow {
    pub session_id: i64,
    pub last_used_at: OffsetDateTime,
    #[sqlx(flatten)]
    pub user: User,
}

pub(super) async fn insert_session(
    db: impl PgExecutor<'_>,
    user_id: i64,
    token_digest: &[u8],
    expires_at: OffsetDateTime,
    client: &ClientInfo,
) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO sessions (user_id, token_digest, expires_at, ip, user_agent)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(user_id)
    .bind(token_digest)
    .bind(expires_at)
    .bind(&client.ip)
    .bind(&client.user_agent)
    .execute(db)
    .await
    .map(|_| ())
}

/// The unexpired session with this token digest, and its user.
pub(super) async fn find_session(
    db: impl PgExecutor<'_>,
    token_digest: &[u8],
) -> sqlx::Result<Option<SessionRow>> {
    // Built once: this runs on every authenticated request.
    static QUERY: LazyLock<String> = LazyLock::new(|| {
        let user_cols = COLUMNS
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
    sqlx::query_as::<_, SessionRow>(sqlx::AssertSqlSafe(QUERY.as_str()))
        .bind(token_digest)
        .fetch_optional(db)
        .await
}

pub(super) async fn touch_session(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("UPDATE sessions SET last_used_at = now() WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

pub(super) async fn delete_session(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM sessions WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

/// Signs a user out everywhere, except for the session `keep` if given.
pub(super) async fn delete_sessions_of(
    db: impl PgExecutor<'_>,
    user_id: i64,
    keep: Option<i64>,
) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2")
        .bind(user_id)
        .bind(keep)
        .execute(db)
        .await
        .map(|_| ())
}

/// Housekeeping; returns how many sessions were removed.
pub async fn delete_expired_sessions(db: impl PgExecutor<'_>) -> sqlx::Result<u64> {
    sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
        .execute(db)
        .await
        .map(|r| r.rows_affected())
}
