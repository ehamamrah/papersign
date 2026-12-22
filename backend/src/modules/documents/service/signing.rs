//! What a recipient's actions do to a document. The signing module decides who is
//! calling and what they may submit; the state changes happen here.

use serde_json::json;
use sqlx::{PgConnection, PgPool};

use super::{lifecycle::notify_next_group, reason_metadata};
use crate::modules::accounts;
use crate::modules::audit;
use crate::modules::documents::{
    domain::{Document, Field, Recipient, recipient_actor},
    events::{DocumentEvent, DocumentEvents},
    links::SigningLinks,
    repo::{documents, fields, recipients},
    status::{DocumentStatus, RecipientStatus, SigningBlock},
};
use crate::platform::{crypto, error::AppResult, http::client::ClientInfo};

#[derive(Clone)]
pub struct SigningDesk {
    db: PgPool,
    links: SigningLinks,
    events: DocumentEvents,
}

/// A recipient who may sign, with their document locked until the transaction
/// ends. Only `SigningDesk::lock_turn` makes one, so a signature or refusal can't
/// be recorded without holding the lock and passing the status check.
pub struct Turn {
    recipient: Recipient,
    document: Document,
}

pub enum TurnLock {
    Open(Box<Turn>),
    Blocked(SigningBlock),
    /// The document or recipient was deleted meanwhile.
    Gone,
}

impl SigningDesk {
    pub fn new(db: PgPool, links: SigningLinks, events: DocumentEvents) -> Self {
        Self { db, links, events }
    }

    /// Finds the recipient for a signing token (looked up by digest, then compared
    /// in constant time against the recomputed token). Draft documents never have
    /// live links, so they are treated as unknown.
    pub async fn find_by_token(&self, token: &str) -> AppResult<Option<(Recipient, Document)>> {
        let mut conn = self.db.acquire().await?;
        if token.is_empty() || token.len() > 128 {
            return Ok(None);
        }
        let digest = crypto::sha256(token.as_bytes());
        let Some(recipient) = recipients::find_by_token_digest(&mut *conn, &digest).await? else {
            return Ok(None);
        };
        if !crypto::constant_time_eq(self.links.token(&recipient).as_bytes(), token.as_bytes()) {
            return Ok(None);
        }
        let document = documents::find(&mut *conn, recipient.document_id).await?;
        Ok(document
            .filter(|d| d.status != DocumentStatus::Draft)
            .map(|document| (recipient, document)))
    }

    /// The fields this recipient fills in.
    pub async fn fields(&self, recipient: &Recipient) -> AppResult<Vec<Field>> {
        Ok(fields::of_recipient(&self.db, recipient.id).await?)
    }

    /// Who asked for the signatures.
    pub async fn sender_name(&self, document: &Document) -> AppResult<String> {
        let owner = accounts::get_user(&self.db, document.owner_id).await?;
        Ok(owner.name)
    }

    /// Records that the recipient opened their link, the first time they do so
    /// while they may sign. Returns the recipient as they are now.
    pub async fn record_view(
        &self,
        mut recipient: Recipient,
        document: &Document,
        client: &ClientInfo,
    ) -> AppResult<Recipient> {
        if recipient.signing_block(document).is_some()
            || !recipient.status.can_become(RecipientStatus::Viewed)
        {
            return Ok(recipient);
        }
        let mut tx = self.db.begin().await?;
        if let Some(viewed_at) = recipients::mark_viewed(&mut tx, recipient.id).await? {
            audit::log(
                &mut tx,
                audit::Event {
                    document_id: document.id,
                    action: "recipient_viewed",
                    actor: &recipient_actor(&recipient),
                    recipient_id: None,
                    client: Some(client),
                    metadata: json!({}),
                },
            )
            .await?;
            recipient.status = RecipientStatus::Viewed;
            recipient.viewed_at = Some(viewed_at);
        }
        tx.commit().await?;
        Ok(recipient)
    }

    /// Locks the recipient's document for the rest of the transaction and re-reads
    /// both, to act on what is true now.
    ///
    /// The document row lock serializes signers finishing at the same moment, so
    /// exactly one of them sees "everyone has signed" and completes the document.
    pub async fn lock_turn(
        &self,
        conn: &mut PgConnection,
        recipient: &Recipient,
    ) -> AppResult<TurnLock> {
        let Some(document) = documents::lock(&mut *conn, recipient.document_id).await? else {
            return Ok(TurnLock::Gone);
        };
        let Some(recipient) =
            recipients::find_in_document(&mut *conn, document.id, recipient.id).await?
        else {
            return Ok(TurnLock::Gone);
        };
        Ok(match recipient.signing_block(&document) {
            Some(block) => TurnLock::Blocked(block),
            None => TurnLock::Open(Box::new(Turn {
                recipient,
                document,
            })),
        })
    }

    /// Stores the submitted values (validated by the caller) and signs. The last
    /// signature completes the document; with sequential signing the others let
    /// the next group in.
    pub async fn record_signature(
        &self,
        conn: &mut PgConnection,
        turn: Turn,
        values: &[(i64, Option<String>)],
        client: &ClientInfo,
    ) -> AppResult<()> {
        let Turn {
            recipient,
            document,
        } = turn;
        fields::set_values(&mut *conn, recipient.id, values).await?;
        recipients::mark_signed(&mut *conn, recipient.id, client).await?;
        audit::log(
            &mut *conn,
            audit::Event {
                document_id: document.id,
                action: "recipient_signed",
                actor: &recipient_actor(&recipient),
                recipient_id: None,
                client: Some(client),
                metadata: json!({
                    "fields_completed": values.iter().filter(|(_, v)| v.is_some()).count(),
                }),
            },
        )
        .await?;

        let recipients = recipients::of_document(&mut *conn, document.id).await?;
        if recipients.iter().all(Recipient::is_signed) {
            documents::mark_completed(&mut *conn, document.id).await?;
            audit::log(
                &mut *conn,
                audit::Event {
                    document_id: document.id,
                    action: "document_completed",
                    actor: &recipient_actor(&recipient),
                    recipient_id: None,
                    client: Some(client),
                    metadata: json!({ "recipient_count": recipients.len() }),
                },
            )
            .await?;
            let event = DocumentEvent::Completed {
                document_id: document.id,
            };
            self.events.publish(conn, event).await?;
        } else {
            documents::touch(&mut *conn, document.id).await?;
            if document.sequential_signing {
                // The next group is notified by PaperSign, not on behalf of this signer.
                notify_next_group(conn, &self.events, &document).await?;
            }
        }
        Ok(())
    }

    /// The recipient refuses to sign, which declines the whole document.
    pub async fn record_refusal(
        &self,
        conn: &mut PgConnection,
        turn: Turn,
        reason: Option<&str>,
        client: &ClientInfo,
    ) -> AppResult<()> {
        let Turn {
            recipient,
            document,
        } = turn;
        recipients::mark_declined(&mut *conn, recipient.id, reason).await?;
        documents::mark_declined(&mut *conn, document.id).await?;
        audit::log(
            &mut *conn,
            audit::Event {
                document_id: document.id,
                action: "recipient_declined",
                actor: &recipient_actor(&recipient),
                recipient_id: None,
                client: Some(client),
                metadata: reason_metadata(reason),
            },
        )
        .await?;
        let event = DocumentEvent::Declined {
            recipient_id: recipient.id,
        };
        self.events.publish(conn, event).await?;
        Ok(())
    }
}
