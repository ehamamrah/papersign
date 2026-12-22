//! The contract's JSON schemas for documents, recipients and fields.

use serde::Serialize;
use time::OffsetDateTime;

use super::{
    domain::{Document, Field, Recipient},
    links::SigningLinks,
    status::{DocumentStatus, RecipientStatus},
};
use crate::modules::accounts::UserRef;
use crate::platform::timefmt;

#[derive(Serialize)]
pub(super) struct RecipientJson {
    id: i64,
    name: String,
    email: String,
    signing_order: i32,
    status: RecipientStatus,
    /// Only for owners/admins (every caller of this type), and only once not pending.
    signing_url: Option<String>,
    #[serde(with = "timefmt::option")]
    sent_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    viewed_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    signed_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    declined_at: Option<OffsetDateTime>,
    decline_reason: Option<String>,
}

impl RecipientJson {
    pub fn new(r: &Recipient, links: &SigningLinks) -> Self {
        Self {
            id: r.id,
            name: r.name.clone(),
            email: r.email.clone(),
            signing_order: r.signing_order,
            status: r.status,
            signing_url: (r.status != RecipientStatus::Pending).then(|| links.url(r)),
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
    id: i64,
    recipient_id: i64,
    field_type: String,
    page: i32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    required: bool,
    label: Option<String>,
    value: Option<String>,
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
pub(super) struct DocumentSummaryJson {
    id: i64,
    title: String,
    status: DocumentStatus,
    page_count: i32,
    owner: UserRef,
    recipients: Vec<RecipientJson>,
    #[serde(with = "timefmt")]
    created_at: OffsetDateTime,
    #[serde(with = "timefmt")]
    updated_at: OffsetDateTime,
    #[serde(with = "timefmt::option")]
    sent_at: Option<OffsetDateTime>,
    #[serde(with = "timefmt::option")]
    completed_at: Option<OffsetDateTime>,
    has_signed_file: bool,
}

impl DocumentSummaryJson {
    pub fn new(
        d: &Document,
        owner: UserRef,
        recipients: &[Recipient],
        links: &SigningLinks,
    ) -> Self {
        Self {
            id: d.id,
            title: d.title.clone(),
            status: d.status,
            page_count: d.page_count,
            owner,
            recipients: recipients
                .iter()
                .map(|r| RecipientJson::new(r, links))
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
pub(super) struct DocumentJson {
    #[serde(flatten)]
    summary: DocumentSummaryJson,
    message: Option<String>,
    sequential_signing: bool,
    fields: Vec<FieldJson>,
    file_name: String,
    file_size: i64,
    signed_file_sha256: Option<String>,
}

impl DocumentJson {
    pub fn new(
        d: &Document,
        owner: UserRef,
        recipients: &[Recipient],
        fields: &[Field],
        links: &SigningLinks,
    ) -> Self {
        Self {
            summary: DocumentSummaryJson::new(d, owner, recipients, links),
            message: d.message.clone(),
            sequential_signing: d.sequential_signing,
            fields: fields_json(fields, recipients),
            file_name: d.file_name.clone(),
            file_size: d.file_size,
            signed_file_sha256: d.signed_file_sha256.clone(),
        }
    }
}

/// Field values are visible once their recipient has signed.
pub(super) fn fields_json(fields: &[Field], recipients: &[Recipient]) -> Vec<FieldJson> {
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
