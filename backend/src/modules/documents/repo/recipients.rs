use sqlx::{PgConnection, PgExecutor};
use time::OffsetDateTime;

use crate::modules::documents::{
    domain::Recipient,
    status::{DocumentStatus, RecipientStatus},
};
use crate::platform::http::client::ClientInfo;

const COLUMNS: &str = "id, document_id, name, email, signing_order, status, token_salt, \
     sent_at, viewed_at, signed_at, declined_at, decline_reason, signed_ip, signed_user_agent";

/// A document's recipients in signing order.
pub async fn of_document(
    db: impl PgExecutor<'_>,
    document_id: i64,
) -> sqlx::Result<Vec<Recipient>> {
    of_documents(db, &[document_id]).await
}

/// The recipients of several documents in one query, each document's in signing order.
pub async fn of_documents(
    db: impl PgExecutor<'_>,
    document_ids: &[i64],
) -> sqlx::Result<Vec<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {COLUMNS} FROM recipients WHERE document_id = ANY($1)
         ORDER BY signing_order, id"
    ))
    .bind(document_ids)
    .fetch_all(db)
    .await
}

pub async fn find(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Option<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!("SELECT {COLUMNS} FROM recipients WHERE id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await
}

pub async fn find_in_document(
    db: impl PgExecutor<'_>,
    document_id: i64,
    id: i64,
) -> sqlx::Result<Option<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {COLUMNS} FROM recipients WHERE id = $1 AND document_id = $2"
    ))
    .bind(id)
    .bind(document_id)
    .fetch_optional(db)
    .await
}

pub async fn find_by_token_digest(
    db: impl PgExecutor<'_>,
    digest: &[u8],
) -> sqlx::Result<Option<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {COLUMNS} FROM recipients WHERE token_digest = $1"
    ))
    .bind(digest)
    .fetch_optional(db)
    .await
}

/// Reserves an id: it is part of the signing token, so it is needed before inserting.
pub async fn next_id(db: impl PgExecutor<'_>) -> sqlx::Result<i64> {
    sqlx::query_scalar("SELECT nextval('recipients_id_seq')")
        .fetch_one(db)
        .await
}

pub struct NewRecipient<'a> {
    pub id: i64,
    pub document_id: i64,
    pub name: &'a str,
    pub email: &'a str,
    pub signing_order: i32,
    pub token_salt: &'a [u8],
    pub token_digest: &'a [u8],
}

pub async fn insert(db: impl PgExecutor<'_>, new: &NewRecipient<'_>) -> sqlx::Result<Recipient> {
    sqlx::query_as::<_, Recipient>(sql!(
        "INSERT INTO recipients (id, document_id, name, email, signing_order, token_salt, token_digest)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING {COLUMNS}"
    ))
    .bind(new.id)
    .bind(new.document_id)
    .bind(new.name)
    .bind(new.email)
    .bind(new.signing_order)
    .bind(new.token_salt)
    .bind(new.token_digest)
    .fetch_one(db)
    .await
}

/// Attributes left at `None` keep their value.
pub struct Changes {
    pub name: Option<String>,
    pub email: Option<String>,
    pub signing_order: Option<i32>,
}

pub async fn update(
    db: impl PgExecutor<'_>,
    id: i64,
    changes: &Changes,
) -> sqlx::Result<Recipient> {
    sqlx::query_as::<_, Recipient>(sql!(
        "UPDATE recipients SET name = COALESCE($2, name), email = COALESCE($3, email),
             signing_order = COALESCE($4, signing_order), updated_at = now()
         WHERE id = $1 RETURNING {COLUMNS}"
    ))
    .bind(id)
    .bind(&changes.name)
    .bind(&changes.email)
    .bind(changes.signing_order)
    .fetch_one(db)
    .await
}

pub async fn delete(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<()> {
    sqlx::query("DELETE FROM recipients WHERE id = $1")
        .bind(id)
        .execute(db)
        .await
        .map(|_| ())
}

/// One UPDATE for the whole group instead of one per recipient.
pub async fn mark_sent(db: impl PgExecutor<'_>, ids: &[i64]) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE recipients SET status = $2, sent_at = now(), updated_at = now()
         WHERE id = ANY($1)",
    )
    .bind(ids)
    .bind(RecipientStatus::Sent.as_str())
    .execute(db)
    .await
    .map(|_| ())
}

/// Records the first view; `None` when it was viewed before or can't be any more.
///
/// One conditional UPDATE: only the first view flips sent → viewed (so the
/// audit event is written once even if the page is opened twice at the same
/// moment), and only while the document is still out for signature. FOR SHARE
/// orders it with void/decline/complete, which lock the document FOR UPDATE,
/// without making concurrent viewers wait on each other.
pub async fn mark_viewed(conn: &mut PgConnection, id: i64) -> sqlx::Result<Option<OffsetDateTime>> {
    sqlx::query_scalar(
        "UPDATE recipients r SET status = $2, viewed_at = now(), updated_at = now()
         WHERE r.id = $1 AND r.status = $3
           AND EXISTS (SELECT 1 FROM documents d
                       WHERE d.id = r.document_id AND d.status = $4 FOR SHARE)
         RETURNING r.viewed_at",
    )
    .bind(id)
    .bind(RecipientStatus::Viewed.as_str())
    .bind(RecipientStatus::Sent.as_str())
    .bind(DocumentStatus::Sent.as_str())
    .fetch_optional(conn)
    .await
}

pub async fn mark_signed(
    db: impl PgExecutor<'_>,
    id: i64,
    client: &ClientInfo,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE recipients SET status = $2, signed_at = now(), signed_ip = $3,
             signed_user_agent = $4, updated_at = now()
         WHERE id = $1",
    )
    .bind(id)
    .bind(RecipientStatus::Signed.as_str())
    .bind(&client.ip)
    .bind(&client.user_agent)
    .execute(db)
    .await
    .map(|_| ())
}

pub async fn mark_declined(
    db: impl PgExecutor<'_>,
    id: i64,
    reason: Option<&str>,
) -> sqlx::Result<()> {
    sqlx::query(
        "UPDATE recipients SET status = $2, declined_at = now(), decline_reason = $3,
             updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(RecipientStatus::Declined.as_str())
    .bind(reason)
    .execute(db)
    .await
    .map(|_| ())
}
