//! One background job per email. See `platform::jobs::Job` before changing a payload.

use serde::{Deserialize, Serialize};

use crate::platform::jobs::Job;

const MAX_ATTEMPTS: i32 = 8;

/// Signing link to a recipient (initial request or reminder).
#[derive(Serialize, Deserialize)]
pub struct SigningRequest {
    pub recipient_id: i64,
    pub reminder: bool,
}

/// Tells a recipient a voided document no longer needs their signature.
/// Plain values rather than ids: the document may be deleted before the job runs.
#[derive(Serialize, Deserialize)]
pub struct SigningCancelled {
    pub recipient_name: String,
    pub recipient_email: String,
    pub title: String,
    pub sender_name: String,
    pub sender_email: String,
    pub reason: Option<String>,
}

/// Tells the owner a recipient declined.
#[derive(Serialize, Deserialize)]
pub struct RecipientDeclined {
    pub recipient_id: i64,
}

/// Completion email with the signed PDF, to the owner (`None`) or a signer.
#[derive(Serialize, Deserialize)]
pub struct DocumentCompleted {
    pub document_id: i64,
    pub recipient_id: Option<i64>,
}

#[derive(Serialize, Deserialize)]
pub struct Welcome {
    pub user_id: i64,
    pub invited_by_name: String,
    pub invited_by_email: String,
}

impl Job for SigningRequest {
    const KIND: &'static str = "signing_request";
    const MAX_ATTEMPTS: i32 = MAX_ATTEMPTS;
}

impl Job for SigningCancelled {
    const KIND: &'static str = "signing_cancelled";
    const MAX_ATTEMPTS: i32 = MAX_ATTEMPTS;
}

impl Job for RecipientDeclined {
    const KIND: &'static str = "recipient_declined";
    const MAX_ATTEMPTS: i32 = MAX_ATTEMPTS;
}

impl Job for DocumentCompleted {
    const KIND: &'static str = "document_completed";
    const MAX_ATTEMPTS: i32 = MAX_ATTEMPTS;
}

impl Job for Welcome {
    const KIND: &'static str = "welcome";
    const MAX_ATTEMPTS: i32 = MAX_ATTEMPTS;
}
