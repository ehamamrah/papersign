//! The owner moving a document along: send, remind, void.

use std::{sync::Arc, time::Duration};

use serde_json::json;
use sqlx::{PgConnection, PgPool};

use super::{load_json, lock_visible, parse_reason, reason_metadata};
use crate::modules::accounts::{self, User};
use crate::modules::audit;
use crate::modules::documents::{
    domain::{Document, Field, Recipient, user_actor},
    dto::{DocumentJson, RecipientJson},
    events::{DocumentEvent, DocumentEvents},
    links::SigningLinks,
    repo::{documents, fields, recipients},
    status::{DocumentStatus, RecipientStatus},
};
use crate::platform::{
    error::{AppError, AppResult},
    http::client::ClientInfo,
    jobs::WorkerSignal,
    ratelimit::RateLimiter,
    validation::{Errors, JsonMap},
};

#[derive(Clone)]
pub struct Lifecycle {
    db: PgPool,
    links: SigningLinks,
    events: DocumentEvents,
    worker: WorkerSignal,
    limiter: Arc<RateLimiter>,
}

impl Lifecycle {
    pub fn new(
        db: PgPool,
        links: SigningLinks,
        events: DocumentEvents,
        worker: WorkerSignal,
        limiter: Arc<RateLimiter>,
    ) -> Self {
        Self {
            db,
            links,
            events,
            worker,
            limiter,
        }
    }

    /// draft → sent: checks the document is ready and notifies the first recipients.
    pub async fn send(&self, user: &User, client: &ClientInfo, id: i64) -> AppResult<DocumentJson> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, id).await?;
        if !doc.status.can_become(DocumentStatus::Sent) {
            return Err(AppError::invalid_state("Only draft documents can be sent"));
        }
        let recipients = recipients::of_document(&mut *tx, doc.id).await?;
        let fields = fields::of_document(&mut *tx, doc.id).await?;
        ensure_ready(&doc, &recipients, &fields)?;

        let doc = documents::mark_sent(&mut *tx, doc.id).await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: doc.id,
                action: "document_sent",
                actor: &user_actor(user),
                recipient_id: None,
                client: Some(client),
                metadata: json!({
                    "recipient_count": recipients.len(),
                    "sequential_signing": doc.sequential_signing,
                }),
            },
        )
        .await?;
        notify_next_group(&mut tx, &self.events, &doc).await?;
        let json = load_json(&mut tx, &self.links, doc.id).await?;
        tx.commit().await?;
        self.worker.wake();
        Ok(json)
    }

    /// sent → voided: signing links stop working and notified recipients are told.
    pub async fn void(
        &self,
        user: &User,
        client: &ClientInfo,
        id: i64,
        body: &JsonMap,
    ) -> AppResult<DocumentJson> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, id).await?;
        if !doc.status.can_become(DocumentStatus::Voided) {
            return Err(AppError::invalid_state(
                "Only documents out for signature can be voided",
            ));
        }
        let reason = parse_reason(body)?;
        let reason = reason.as_deref();

        documents::mark_voided(&mut *tx, doc.id, reason).await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: doc.id,
                action: "document_voided",
                actor: &user_actor(user),
                recipient_id: None,
                client: Some(client),
                metadata: reason_metadata(reason),
            },
        )
        .await?;

        // Everyone who already received a link learns that it no longer works.
        let owner = accounts::get_user(&mut *tx, doc.owner_id).await?;
        let mut notified = recipients::of_document(&mut *tx, doc.id).await?;
        notified.retain(|r| r.status != RecipientStatus::Pending);
        let event = DocumentEvent::Voided {
            document: &doc,
            owner: &owner,
            notified: &notified,
            reason,
        };
        self.events.publish(&mut tx, event).await?;
        let json = load_json(&mut tx, &self.links, doc.id).await?;
        tx.commit().await?;
        self.worker.wake();
        Ok(json)
    }

    /// Asks a recipient who hasn't signed yet again.
    pub async fn remind(
        &self,
        user: &User,
        client: &ClientInfo,
        document_id: i64,
        recipient_id: i64,
    ) -> AppResult<RecipientJson> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, document_id).await?;
        let recipient = recipients::find_in_document(&mut *tx, doc.id, recipient_id)
            .await?
            .ok_or_else(AppError::not_found)?;
        if doc.status != DocumentStatus::Sent {
            return Err(AppError::invalid_state(
                "Reminders can only be sent for documents out for signature",
            ));
        }
        if !recipient.status.awaits_signature() {
            return Err(AppError::invalid_state(
                "This recipient is not waiting to sign",
            ));
        }
        // Every reminder is an email to an address the sender typed in: cap them so
        // the instance can't be used to flood someone's inbox.
        self.limiter.check(
            format!("remind:{}", recipient.id),
            3,
            Duration::from_secs(3600),
        )?;
        let event = DocumentEvent::Reminded {
            recipient_id: recipient.id,
        };
        self.events.publish(&mut tx, event).await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: doc.id,
                action: "reminder_sent",
                actor: &user_actor(user),
                recipient_id: Some(recipient.id),
                client: Some(client),
                metadata: json!({
                    "recipient_name": recipient.name,
                    "recipient_email": recipient.email,
                }),
            },
        )
        .await?;
        tx.commit().await?;
        self.worker.wake();
        Ok(RecipientJson::new(&recipient, &self.links))
    }
}

/// Marks the next group of recipients `sent` and announces it is their turn:
/// everyone still pending, or with sequential signing only those with the lowest
/// `signing_order` that still has unsigned recipients.
pub(super) async fn notify_next_group(
    conn: &mut PgConnection,
    events: &DocumentEvents,
    document: &Document,
) -> anyhow::Result<()> {
    let recipients = recipients::of_document(&mut *conn, document.id).await?;
    let current_order = recipients
        .iter()
        .filter(|r| !r.is_signed())
        .map(|r| r.signing_order)
        .min();
    let recipient_ids: Vec<i64> = recipients
        .iter()
        .filter(|r| r.status.can_become(RecipientStatus::Sent))
        .filter(|r| !document.sequential_signing || Some(r.signing_order) == current_order)
        .map(|r| r.id)
        .collect();
    if recipient_ids.is_empty() {
        return Ok(());
    }
    recipients::mark_sent(&mut *conn, &recipient_ids).await?;
    let event = DocumentEvent::RecipientsNotified {
        recipient_ids: &recipient_ids,
    };
    events.publish(conn, event).await
}

/// Everything that would make the document impossible to sign, reported at once.
fn ensure_ready(doc: &Document, recipients: &[Recipient], fields: &[Field]) -> AppResult<()> {
    let mut problems = Errors::new();
    if recipients.is_empty() {
        problems.add("recipients", "add at least one recipient");
    }
    for r in recipients {
        if !fields.iter().any(|f| f.recipient_id == r.id) {
            problems.add(
                "fields",
                format!("{} ({}) has no fields to fill in", r.name, r.email),
            );
        }
    }
    let orphans = fields
        .iter()
        .filter(|f| !recipients.iter().any(|r| r.id == f.recipient_id))
        .count();
    if orphans > 0 {
        problems.add(
            "fields",
            format!("{orphans} field(s) are not assigned to a recipient"),
        );
    }
    let out_of_range = fields.iter().filter(|f| f.page > doc.page_count).count();
    if out_of_range > 0 {
        problems.add(
            "fields",
            format!("{out_of_range} field(s) are on pages that don't exist"),
        );
    }
    if problems.is_empty() {
        Ok(())
    } else {
        Err(AppError::NotReady {
            message: "The document is not ready to be sent".into(),
            details: problems.0,
        })
    }
}
