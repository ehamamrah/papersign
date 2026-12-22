//! The contract's `SigningSession`: what the signing page shows.

use serde::Serialize;

use crate::modules::accounts::User;
use crate::modules::documents::{
    Document, DocumentStatus, Field, FieldJson, Recipient, RecipientStatus, SigningBlock,
};

#[derive(Serialize)]
struct SessionDocument {
    title: String,
    message: Option<String>,
    page_count: i32,
    owner_name: String,
    status: DocumentStatus,
    has_signed_file: bool,
}

#[derive(Serialize)]
struct SessionRecipient {
    name: String,
    email: String,
    status: RecipientStatus,
}

#[derive(Serialize)]
pub struct SigningSession {
    document: SessionDocument,
    recipient: SessionRecipient,
    fields: Vec<FieldJson>,
    can_sign: bool,
    /// Why `can_sign` is false.
    reason: Option<SigningBlock>,
}

impl SigningSession {
    pub fn new(recipient: Recipient, document: Document, owner: User, fields: &[Field]) -> Self {
        let reason = recipient.signing_block(&document);
        Self {
            fields: fields
                .iter()
                .map(|f| FieldJson::new(f, recipient.is_signed()))
                .collect(),
            can_sign: reason.is_none(),
            reason,
            document: SessionDocument {
                has_signed_file: document.has_signed_file(),
                title: document.title,
                message: document.message,
                page_count: document.page_count,
                owner_name: owner.name,
                status: document.status,
            },
            recipient: SessionRecipient {
                name: recipient.name,
                email: recipient.email,
                status: recipient.status,
            },
        }
    }
}
