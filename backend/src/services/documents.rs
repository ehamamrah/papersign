//! Loading documents and their children, with visibility rules.

use sqlx::{PgConnection, PgPool};

use crate::{
    auth::AuthUser,
    config::Config,
    error::{AppError, AppResult},
    models::{
        DOCUMENT_COLUMNS, Document, DocumentJson, DocumentSummaryJson, FIELD_COLUMNS, Field,
        FieldJson, OwnerRef, RECIPIENT_COLUMNS, Recipient, USER_COLUMNS, User,
    },
};

/// A document the user may see: admins see every document, members only their own.
/// Anything else is a 404 (never a 403) so existence is not leaked.
pub async fn find_visible(db: &PgPool, user: &AuthUser, id: i64) -> AppResult<Document> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {DOCUMENT_COLUMNS} FROM documents WHERE id = $1 AND ($2 OR owner_id = $3)"
    ))
    .bind(id)
    .bind(user.is_admin())
    .bind(user.id)
    .fetch_optional(db)
    .await?
    .ok_or_else(AppError::not_found)
}

/// Same as `find_visible`, locking the row (`FOR UPDATE`) inside a transaction.
pub async fn lock_visible(
    conn: &mut PgConnection,
    user: &AuthUser,
    id: i64,
) -> AppResult<Document> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {DOCUMENT_COLUMNS} FROM documents WHERE id = $1 AND ($2 OR owner_id = $3) FOR UPDATE"
    ))
    .bind(id)
    .bind(user.is_admin())
    .bind(user.id)
    .fetch_optional(conn)
    .await?
    .ok_or_else(AppError::not_found)
}

pub async fn lock(conn: &mut PgConnection, id: i64) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {DOCUMENT_COLUMNS} FROM documents WHERE id = $1 FOR UPDATE"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await
}

pub async fn get(conn: &mut PgConnection, id: i64) -> sqlx::Result<Option<Document>> {
    sqlx::query_as::<_, Document>(sql!(
        "SELECT {DOCUMENT_COLUMNS} FROM documents WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await
}

pub async fn recipients(conn: &mut PgConnection, document_id: i64) -> sqlx::Result<Vec<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {RECIPIENT_COLUMNS} FROM recipients WHERE document_id = $1 ORDER BY signing_order, id"
    ))
    .bind(document_id)
    .fetch_all(conn)
    .await
}

pub async fn fields(conn: &mut PgConnection, document_id: i64) -> sqlx::Result<Vec<Field>> {
    sqlx::query_as::<_, Field>(sql!(
        "SELECT {FIELD_COLUMNS} FROM fields WHERE document_id = $1 ORDER BY page, y, x, id"
    ))
    .bind(document_id)
    .fetch_all(conn)
    .await
}

pub async fn user(conn: &mut PgConnection, id: i64) -> sqlx::Result<User> {
    sqlx::query_as::<_, User>(sql!("SELECT {USER_COLUMNS} FROM users WHERE id = $1"))
        .bind(id)
        .fetch_one(conn)
        .await
}

pub fn owner_ref(user: &User) -> OwnerRef {
    OwnerRef {
        id: user.id,
        name: user.name.clone(),
        email: user.email.clone(),
    }
}

/// Field values are visible once their recipient has signed.
pub fn fields_json(fields: &[Field], recipients: &[Recipient]) -> Vec<FieldJson> {
    fields
        .iter()
        .map(|f| {
            let signed = recipients
                .iter()
                .any(|r| r.id == f.recipient_id && r.is_signed());
            FieldJson::new(f, signed)
        })
        .collect()
}

/// The full `Document` schema.
pub async fn document_json(
    conn: &mut PgConnection,
    config: &Config,
    document_id: i64,
) -> AppResult<DocumentJson> {
    let document = get(conn, document_id)
        .await?
        .ok_or_else(AppError::not_found)?;
    let owner = user(conn, document.owner_id).await?;
    let recipients = recipients(conn, document.id).await?;
    let fields = fields(conn, document.id).await?;
    Ok(DocumentJson {
        summary: DocumentSummaryJson::new(&document, owner_ref(&owner), &recipients, config),
        message: document.message.clone(),
        sequential_signing: document.sequential_signing,
        fields: fields_json(&fields, &recipients),
        file_name: document.file_name.clone(),
        file_size: document.file_size,
        signed_file_sha256: document.signed_file_sha256.clone(),
    })
}
