//! What other modules may read and record without going through a use case above.

use async_trait::async_trait;
use serde_json::json;
use sqlx::{PgConnection, PgExecutor};

use super::{
    domain::{Document, Field, Recipient},
    repo::{documents, fields, recipients},
};
use crate::modules::accounts::UserContent;
use crate::modules::audit::{self, Actor};

pub async fn find_document(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Option<Document>> {
    documents::find(db, id).await
}

pub async fn find_recipient(db: impl PgExecutor<'_>, id: i64) -> sqlx::Result<Option<Recipient>> {
    recipients::find(db, id).await
}

/// In signing order.
pub async fn recipients_of(
    db: impl PgExecutor<'_>,
    document_id: i64,
) -> sqlx::Result<Vec<Recipient>> {
    recipients::of_document(db, document_id).await
}

pub async fn fields_of(db: impl PgExecutor<'_>, document_id: i64) -> sqlx::Result<Vec<Field>> {
    fields::of_document(db, document_id).await
}

/// The final PDF, already in storage under `key`.
pub struct SignedFile<'a> {
    pub key: &'a str,
    pub sha256: &'a str,
    pub byte_size: usize,
}

/// Attaches the final PDF to a document. `false` when the document is gone or
/// already has one (another run of the job was faster).
pub async fn record_signed_file(
    conn: &mut PgConnection,
    document_id: i64,
    file: &SignedFile<'_>,
) -> sqlx::Result<bool> {
    match documents::lock(&mut *conn, document_id).await? {
        Some(document) if !document.has_signed_file() => {}
        _ => return Ok(false),
    }
    documents::set_signed_file(&mut *conn, document_id, file.key, file.sha256).await?;
    audit::log(
        conn,
        audit::Event {
            document_id,
            action: "signed_file_generated",
            actor: &Actor::system(),
            recipient_id: None,
            client: None,
            metadata: json!({ "sha256": file.sha256, "byte_size": file.byte_size }),
        },
    )
    .await?;
    Ok(true)
}

/// Keeps a deleted user's documents by handing them to someone else.
pub struct OwnedDocuments;

#[async_trait]
impl UserContent for OwnedDocuments {
    async fn reassign(&self, conn: &mut PgConnection, from: i64, to: i64) -> anyhow::Result<()> {
        Ok(documents::reassign(conn, from, to).await?)
    }
}
