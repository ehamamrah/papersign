use sqlx::FromRow;
use time::OffsetDateTime;

use super::status::{DocumentStatus, RecipientStatus, SigningBlock, signing_block};
use crate::modules::accounts::User;
use crate::modules::audit::Actor;

#[derive(Debug, Clone, FromRow)]
pub struct Document {
    pub id: i64,
    pub owner_id: i64,
    pub title: String,
    pub message: Option<String>,
    #[sqlx(try_from = "String")]
    pub status: DocumentStatus,
    pub sequential_signing: bool,
    pub page_count: i32,
    pub file_name: String,
    pub file_size: i64,
    pub original_path: String,
    pub original_sha256: String,
    pub signed_path: Option<String>,
    pub signed_file_sha256: Option<String>,
    pub sent_at: Option<OffsetDateTime>,
    pub completed_at: Option<OffsetDateTime>,
    pub created_at: OffsetDateTime,
    pub updated_at: OffsetDateTime,
}

impl Document {
    pub fn has_signed_file(&self) -> bool {
        self.signed_path.is_some() && self.signed_file_sha256.is_some()
    }

    /// `my-contract-signed.pdf`
    pub fn signed_file_name(&self) -> String {
        let mut slug = String::new();
        for c in self.title.chars() {
            if c.is_alphanumeric() {
                slug.extend(c.to_lowercase());
            } else if !slug.ends_with('-') && !slug.is_empty() {
                slug.push('-');
            }
        }
        let slug: String = slug.trim_end_matches('-').chars().take(80).collect();
        let slug = slug.trim_end_matches('-');
        if slug.is_empty() {
            "document-signed.pdf".into()
        } else {
            format!("{slug}-signed.pdf")
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct Recipient {
    pub id: i64,
    pub document_id: i64,
    pub name: String,
    pub email: String,
    pub signing_order: i32,
    #[sqlx(try_from = "String")]
    pub status: RecipientStatus,
    pub(super) token_salt: Vec<u8>,
    pub sent_at: Option<OffsetDateTime>,
    pub viewed_at: Option<OffsetDateTime>,
    pub signed_at: Option<OffsetDateTime>,
    pub declined_at: Option<OffsetDateTime>,
    pub decline_reason: Option<String>,
    pub signed_ip: Option<String>,
    pub signed_user_agent: Option<String>,
}

impl Recipient {
    pub fn is_signed(&self) -> bool {
        self.status == RecipientStatus::Signed
    }

    /// Why this recipient of `document` can't sign right now (`None` = may sign).
    pub fn signing_block(&self, document: &Document) -> Option<SigningBlock> {
        signing_block(document.status, self.status)
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct Field {
    pub id: i64,
    pub recipient_id: i64,
    pub field_type: String,
    pub page: i32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub required: bool,
    pub label: Option<String>,
    pub value: Option<String>,
}

pub const FIELD_TYPES: [&str; 7] = [
    "signature",
    "initials",
    "date",
    "text",
    "checkbox",
    "name",
    "email",
];

/// Acting as the signed-in user.
pub(super) fn user_actor(user: &User) -> Actor {
    Actor::user(user.id, &user.name, &user.email)
}

pub(super) fn recipient_actor(recipient: &Recipient) -> Actor {
    Actor::recipient(recipient.id, &recipient.name, &recipient.email)
}
