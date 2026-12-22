use sqlx::{PgConnection, PgExecutor};

use crate::modules::accounts::User;
use crate::modules::documents::{domain::Document, status::DocumentStatus};

pub(super) const COLUMNS: &str = "id, owner_id, title, message, status, sequential_signing, page_count, \
     file_name, file_size, original_path, original_sha256, signed_path, signed_file_sha256, \
     sent_at, completed_at, created_at, updated_at";

/// A document the user may see: admins see every document, members only their own.
pub async fn find_visible(
    db: impl PgExecutor<'_>,
    user: &User,
    id: i64,
) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {COLUMNS} FROM documents WHERE id = $1 AND ($2 OR owner_id = $3)"
    ))
    .bind(id)
    .bind(user.is_admin())
    .bind(user.id)
    .fetch_optional(db)
    .await
}

/// Same as `find_visible`, locking the row (`FOR UPDATE`) inside a transaction.
pub async fn lock_visible(
    conn: &mut PgConnection,
    user: &User,
    id: i64,
) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {COLUMNS} FROM documents WHERE id = $1 AND ($2 OR owner_id = $3) FOR UPDATE"
    ))
    .bind(id)
    .bind(user.is_admin())
    .bind(user.id)
    .fetch_optional(conn)
    .await
}

pub async fn lock(conn: &mut PgConnection, id: i64) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {COLUMNS} FROM documents WHERE id = $1 FOR UPDATE"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await
}

pub async fn find(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!("SELECT {COLUMNS} FROM documents WHERE id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await
}

/// Reserves an id, so files can be stored under it before the row exists.
pub async fn next_id(db: impl PgExecutor<'_>) -> sqlx::Result<i64> {
    sqlx::query_scalar("SELECT nextval('documents_id_seq')")
        .fetch_one(db)
        .await
}

pub struct NewDocument<'a> {
    pub id: i64,
    pub owner_id: i64,
    pub title: &'a str,
    pub page_count: i32,
    pub file_name: &'a str,
    pub file_size: i64,
    pub original_path: &'a str,
    pub original_sha256: &'a str,
}

pub async fn insert(db: impl PgExecutor<'_>, new: &NewDocument<'_>) -> sqlx::Result<()> {
    sqlx::query(
        "INSERT INTO documents (id, owner_id, title, page_count, file_name, file_size,
             original_path, original_sha256)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(new.id)
    .bind(new.owner_id)
    .bind(new.title)
    .bind(new.page_count)
    .bind(new.file_name)
    .bind(new.file_size)
    .bind(new.original_path)
    .bind(new.original_sha256)
    .execute(db)
    .await
    .map(|_| ())
}

/// Attributes left at `None` keep their value.
pub struct Changes {
    pub title: Option<String>,
    /// `Some(None)` clears the message.
    pub message: Option<Option<String>>,
    pub sequential_signing: Option<bool>,
}

pub async fn update(db: impl PgExecutor<'_>, id: i64, changes: &Changes) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE documents SET title = COALESCE($2, title),
             message = CASE WHEN $3 THEN $4 ELSE message END,
             sequential_signing = COALESCE($5, sequential_signing),
             updated_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(&changes.title)
    .bind(changes.message.is_some())
    .bind(changes.message.as_ref().and_then(|m| m.as_deref()))
    .bind(changes.sequential_signing)
    .execute(db)
    .await
    .map(|_| ())
}

/// Bumps `updated_at` after a change to recipients or fields.
pub async fn touch(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("UPDATE documents SET updated_at = now() WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

pub async fn delete(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM documents WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

pub async fn reassign(db: impl PgExecutor<'_>, from: i64, to: i64) -> sqlx::Result<()> {
    sqlx::query("UPDATE documents SET owner_id = $2, updated_at = now() WHERE owner_id = $1")
        .bind(from)
        .bind(to)
        .execute(db)
        .await
        .map(|_| ())
}

pub async fn mark_sent(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Document> {
    sqlx::query_as::<_, Document>(sql!(
        "UPDATE documents SET status = $2, sent_at = now(), updated_at = now()
         WHERE id = $1 RETURNING {COLUMNS}"
    ))
    .bind(id)
    .bind(DocumentStatus::Sent.as_str())
    .fetch_one(db)
    .await
}

pub async fn mark_completed(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE documents SET status = $2, completed_at = now(), updated_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(DocumentStatus::Completed.as_str())
    .execute(db)
    .await
    .map(|_| ())
}

pub async fn mark_declined(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("UPDATE documents SET status = $2, updated_at = now() WHERE id = $1")
        .bind(id)
        .bind(DocumentStatus::Declined.as_str())
        .execute(db)
        .await
        .map(|_| ())
}

pub async fn mark_voided(
    db: impl PgExecutor<'_>,
    id: i64,
    reason: Option<&str>,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE documents SET status = $2, voided_at = now(), void_reason = $3,
             updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(DocumentStatus::Voided.as_str())
    .bind(reason)
    .execute(db)
    .await
    .map(|_| ())
}

pub async fn set_signed_file(
    db: impl PgExecutor<'_>,
    id: i64,
    path: &str,
    sha256: &str,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE documents SET signed_path = $2, signed_file_sha256 = $3, updated_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(path)
    .bind(sha256)
    .execute(db)
    .await
    .map(|_| ())
}
