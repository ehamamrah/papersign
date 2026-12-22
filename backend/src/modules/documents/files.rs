//! Where a document's files live: `documents/<id>/original.pdf` and
//! `documents/<id>/signed.pdf`.

use crate::platform::storage::FileStorage;

pub fn original_key(document_id: i64) -> String {
    format!("documents/{document_id}/original.pdf")
}

pub fn signed_key(document_id: i64) -> String {
    format!("documents/{document_id}/signed.pdf")
}

/// Removes a document's folder (best effort).
pub async fn delete_all(storage: &dyn FileStorage, document_id: i64) {
    if let Err(err) = storage
        .delete_all(&format!("documents/{document_id}"))
        .await
    {
        tracing::warn!(document_id, error = %err, "could not remove document files");
    }
}
