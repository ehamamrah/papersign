//! What happens to documents, announced to whoever needs to react.

use std::sync::Arc;

use async_trait::async_trait;
use sqlx::PgConnection;

use super::domain::{Document, Recipient};
use crate::modules::accounts::User;

pub enum DocumentEvent<'a> {
    /// It is these recipients' turn to sign.
    RecipientsNotified { recipient_ids: &'a [i64] },
    /// The sender asked a recipient again.
    Reminded { recipient_id: i64 },
    Voided {
        document: &'a Document,
        owner: &'a User,
        /// Everyone who already received a link.
        notified: &'a [Recipient],
        reason: Option<&'a str>,
    },
    /// This recipient refused to sign, which ends the whole document.
    Declined { recipient_id: i64 },
    /// Everyone has signed.
    Completed { document_id: i64 },
}

/// Reacts to document events.
///
/// Called inside the transaction that makes the change: whatever a subscriber
/// writes with `conn` (typically background jobs) is committed or rolled back with
/// it, and an error undoes the change itself. Subscribers must not do slow work here.
#[async_trait]
pub trait DocumentSubscriber: Send + Sync {
    async fn on_event(
        &self,
        conn: &mut PgConnection,
        event: &DocumentEvent<'_>,
    ) -> anyhow::Result<()>;
}

/// The subscribers, called in order.
#[derive(Clone, Default)]
pub struct DocumentEvents {
    subscribers: Vec<Arc<dyn DocumentSubscriber>>,
}

impl DocumentEvents {
    pub fn subscribe(mut self, subscriber: Arc<dyn DocumentSubscriber>) -> Self {
        self.subscribers.push(subscriber);
        self
    }

    pub(super) async fn publish(
        &self,
        conn: &mut PgConnection,
        event: DocumentEvent<'_>,
    ) -> anyhow::Result<()> {
        for subscriber in &self.subscribers {
            subscriber.on_event(conn, &event).await?;
        }
        Ok(())
    }
}
