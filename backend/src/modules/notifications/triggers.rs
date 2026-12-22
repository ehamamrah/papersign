//! Which emails each event leads to. Nothing is sent here: the jobs are written in
//! the transaction of the event, and `handlers` sends the emails later.

use async_trait::async_trait;
use sqlx::PgConnection;

use super::jobs::{
    DocumentCompleted, RecipientDeclined, SigningCancelled, SigningRequest, Welcome,
};
use crate::modules::accounts::{InvitationNotifier, User};
use crate::modules::documents::{DocumentEvent, DocumentSubscriber};
use crate::platform::jobs::{enqueue, enqueue_many};

pub struct EmailTriggers;

#[async_trait]
impl DocumentSubscriber for EmailTriggers {
    async fn on_event(
        &self,
        conn: &mut PgConnection,
        event: &DocumentEvent<'_>,
    ) -> anyhow::Result<()> {
        match *event {
            DocumentEvent::RecipientsNotified { recipient_ids } => {
                let requests: Vec<_> = recipient_ids
                    .iter()
                    .map(|&recipient_id| SigningRequest {
                        recipient_id,
                        reminder: false,
                    })
                    .collect();
                enqueue_many(conn, &requests).await
            }
            DocumentEvent::Reminded { recipient_id } => {
                let reminder = SigningRequest {
                    recipient_id,
                    reminder: true,
                };
                enqueue(conn, &reminder).await
            }
            DocumentEvent::Voided {
                document,
                owner,
                notified,
                reason,
            } => {
                let cancellations: Vec<_> = notified
                    .iter()
                    .map(|r| SigningCancelled {
                        recipient_name: r.name.clone(),
                        recipient_email: r.email.clone(),
                        title: document.title.clone(),
                        sender_name: owner.name.clone(),
                        sender_email: owner.email.clone(),
                        reason: reason.map(str::to_string),
                    })
                    .collect();
                enqueue_many(conn, &cancellations).await
            }
            DocumentEvent::Declined { recipient_id } => {
                enqueue(conn, &RecipientDeclined { recipient_id }).await
            }
            // Completion emails carry the signed PDF, so they wait until it exists.
            DocumentEvent::Completed { .. } => Ok(()),
        }
    }
}

#[async_trait]
impl InvitationNotifier for EmailTriggers {
    async fn user_invited(
        &self,
        conn: &mut PgConnection,
        user: &User,
        invited_by: &User,
    ) -> anyhow::Result<()> {
        let welcome = Welcome {
            user_id: user.id,
            invited_by_name: invited_by.name.clone(),
            invited_by_email: invited_by.email.clone(),
        };
        enqueue(conn, &welcome).await
    }
}

impl EmailTriggers {
    /// The signed PDF is ready: one email to the owner, then one to every signer.
    pub async fn signed_file_ready(
        &self,
        conn: &mut PgConnection,
        document_id: i64,
        signer_ids: &[i64],
    ) -> anyhow::Result<()> {
        let emails: Vec<_> = std::iter::once(None)
            .chain(signer_ids.iter().copied().map(Some))
            .map(|recipient_id| DocumentCompleted {
                document_id,
                recipient_id,
            })
            .collect();
        enqueue_many(conn, &emails).await
    }
}
