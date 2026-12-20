//! Database rows and their JSON representations (exactly the contract's schemas).

use serde::Serialize;
use sqlx::FromRow;
use time::OffsetDateTime;

use crate::{config::Config, crypto, timefmt};

// ------------------------------------------------------------------ rows

#[derive(Debug, Clone, FromRow)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub password_hash: String,
    pub role: String,
    pub created_at: OffsetDateTime,
}

impl User {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }
}

pub const USER_COLUMNS: &str = "id, name, email, password_hash, role, created_at";

#[derive(Debug, Clone, FromRow)]
pub struct Document {
    pub id: i64,
    pub owner_id: i64,
    pub title: String,
    pub message: Option<String>,
    pub status: String,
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
    pub voided_at: Option<OffsetDateTime>,
    pub void_reason: Option<String>,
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

pub const DOCUMENT_COLUMNS: &str = "id, owner_id, title, message, status, sequential_signing, page_count, \
     file_name, file_size, original_path, original_sha256, signed_path, signed_file_sha256, \
     sent_at, completed_at, voided_at, void_reason, created_at, updated_at";

#[derive(Debug, Clone, FromRow)]
pub struct Recipient {
    pub id: i64,
    pub document_id: i64,
    pub name: String,
    pub email: String,
    pub signing_order: i32,
    pub status: String,
    pub token_salt: Vec<u8>,
    pub sent_at: Option<OffsetDateTime>,
    pub viewed_at: Option<OffsetDateTime>,
    pub signed_at: Option<OffsetDateTime>,
    pub declined_at: Option<OffsetDateTime>,
    pub decline_reason: Option<String>,
    pub signed_ip: Option<String>,
    pub signed_user_agent: Option<String>,
}

impl Recipient {
    pub fn signing_token(&self, config: &Config) -> String {
        crypto::signing_token(&config.secret_key, self.id, &self.token_salt)
    }

    pub fn signing_url(&self, config: &Config) -> String {
        format!("{}/sign/{}", config.app_url, self.signing_token(config))
    }

    pub fn is_signed(&self) -> bool {
        self.status == "signed"
    }

    pub fn is_pending(&self) -> bool {
        self.status == "pending"
    }

    pub fn awaiting_signature(&self) -> bool {
        self.status == "sent" || self.status == "viewed"
    }
}

pub const RECIPIENT_COLUMNS: &str = "id, document_id, name, email, signing_order, status, token_salt, \
     sent_at, viewed_at, signed_at, declined_at, decline_reason, signed_ip, signed_user_agent";

#[derive(Debug, Clone, FromRow)]
pub struct Field {
    pub id: i64,
    pub document_id: i64,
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

pub const FIELD_COLUMNS: &str =
    "id, document_id, recipient_id, field_type, page, x, y, width, height, required, label, value";

pub const FIELD_TYPES: [&str; 7] = [
    "signature", "initials", "date", "text", "checkbox", "name", "email",
];

pub const DOCUMENT_STATUSES: [&str; 5] = ["draft", "sent", "completed", "declined", "voided"];

#[derive(Debug, Clone, FromRow)]
pub struct AuditEvent {
    pub id: i64,
    pub action: String,
    pub actor_name: Option<String>,
    pub actor_email: Option<String>,
    pub ip: Option<String>,
    pub user_agent: Option<String>,
    pub metadata: serde_json::Value,
    pub created_at: OffsetDateTime,
}

pub const AUDIT_COLUMNS: &str =
    "id, action, actor_name, actor_email, ip, user_agent, metadata, created_at";

// ------------------------------------------------------------------ JSON

#[derive(Serialize)]
pub struct UserJson {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub role: String,
    #[serde(with = "timefmt")]
    pub created_at: OffsetDateTime,
}

impl From<&User> for UserJson {
    fn from(u: &User) -> Self {
        Self {
            id: u.id,
            name: u.name.clone(),
            email: u.email.clone(),
            role: u.role.clone(),
            created_at: u.created_at,
        }
    }
}

#[derive(Serialize, Clone, FromRow)]
pub struct OwnerRef {
    pub id: i64,
    pub name: String,
    pub email: String,
}

#[derive(Serialize)]
pub struct RecipientJson {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub signing_order: i32,
    pub status: String,
    /// Only for owners/admins (every caller of this type), and only once not pending.
    pub signing_url: Option<String>,
    #[serde(with = "timefmt::option")]
    pub sent_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    pub viewed_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    pub signed_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    pub declined_at: Option<OffsetDateTime>,
    pub decline_reason: Option<String>,
}

impl RecipientJson {
    pub fn new(r: &Recipient, config: &Config) -> Self {
        Self {
            id: r.id,
            name: r.name.clone(),
            email: r.email.clone(),
            signing_order: r.signing_order,
            status: r.status.clone(),
            signing_url: (!r.is_pending()).then(|| r.signing_url(config)),
            sent_at: r.sent_at,
            viewed_at: r.viewed_at,
            signed_at: r.signed_at,
            declined_at: r.declined_at,
            decline_reason: r.decline_reason.clone(),
        }
    }
}

#[derive(Serialize)]
pub struct FieldJson {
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

impl FieldJson {
    /// `show_value`: values are only exposed once the field's recipient has signed.
    pub fn new(f: &Field, show_value: bool) -> Self {
        Self {
            id: f.id,
            recipient_id: f.recipient_id,
            field_type: f.field_type.clone(),
            page: f.page,
            x: f.x,
            y: f.y,
            width: f.width,
            height: f.height,
            required: f.required,
            label: f.label.clone(),
            value: if show_value { f.value.clone() } else { None },
        }
    }
}

#[derive(Serialize)]
pub struct DocumentSummaryJson {
    pub id: i64,
    pub title: String,
    pub status: String,
    pub page_count: i32,
    pub owner: OwnerRef,
    pub recipients: Vec<RecipientJson>,
    #[serde(with = "timefmt")]
    pub created_at: OffsetDateTime,
    #[serde(with = "timefmt")]
    pub updated_at: OffsetDateTime,
    #[serde(with = "timefmt::option")]
    pub sent_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    pub completed_at: Option<OffsetDateTime>,
    pub has_signed_file: bool,
}

impl DocumentSummaryJson {
    pub fn new(d: &Document, owner: OwnerRef, recipients: &[Recipient], config: &Config) -> Self {
        Self {
            id: d.id,
            title: d.title.clone(),
            status: d.status.clone(),
            page_count: d.page_count,
            owner,
            recipients: recipients
                .iter()
                .map(|r| RecipientJson::new(r, config))
                .collect(),
            created_at: d.created_at,
            updated_at: d.updated_at,
            sent_at: d.sent_at,
            completed_at: d.completed_at,
            has_signed_file: d.has_signed_file(),
        }
    }
}

#[derive(Serialize)]
pub struct DocumentJson {
    #[serde(flatten)]
    pub summary: DocumentSummaryJson,
    pub message: Option<String>,
    pub sequential_signing: bool,
    pub fields: Vec<FieldJson>,
    pub file_name: String,
    pub file_size: i64,
    pub signed_file_sha256: Option<String>,
}

#[derive(Serialize)]
pub struct AuditEventJson {
    pub id: i64,
    pub action: String,
    pub actor_name: Option<String>,
    pub actor_email: Option<String>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub metadata: serde_json::Value,
    #[serde(with = "timefmt")]
    pub created_at: OffsetDateTime,
}

impl From<&AuditEvent> for AuditEventJson {
    fn from(e: &AuditEvent) -> Self {
        Self {
            id: e.id,
            action: e.action.clone(),
            actor_name: e.actor_name.clone(),
            actor_email: e.actor_email.clone(),
            ip_address: e.ip.clone(),
            user_agent: e.user_agent.clone(),
            metadata: if e.metadata.is_object() {
                e.metadata.clone()
            } else {
                serde_json::json!({})
            },
            created_at: e.created_at,
        }
    }
}
