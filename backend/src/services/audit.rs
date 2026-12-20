//! Audit trail writer. Every state change records who did it, from where, and when.

use serde_json::Value;
use sqlx::PgConnection;

use crate::{client::ClientInfo, models::Recipient, models::User};

/// Who performed an action. Name/email are snapshotted on the event.
#[derive(Default, Clone)]
pub struct Actor {
    pub user_id: Option<i64>,
    pub recipient_id: Option<i64>,
    pub name: Option<String>,
    pub email: Option<String>,
}

impl Actor {
    /// PaperSign itself (background jobs, automatic progression).
    pub fn system() -> Self {
        Self::default()
    }

    pub fn user(user: &User) -> Self {
        Self {
            user_id: Some(user.id),
            recipient_id: None,
            name: Some(user.name.clone()),
            email: Some(user.email.clone()),
        }
    }

    pub fn recipient(recipient: &Recipient) -> Self {
        Self {
            user_id: None,
            recipient_id: Some(recipient.id),
            name: Some(recipient.name.clone()),
            email: Some(recipient.email.clone()),
        }
    }
}

pub struct Event<'a> {
    pub document_id: i64,
    pub action: &'static str,
    pub actor: &'a Actor,
    /// The recipient the event is about, when not the actor (e.g. `email_sent`).
    pub recipient_id: Option<i64>,
    pub client: Option<&'a ClientInfo>,
    pub metadata: Value,
}

pub async fn log(conn: &mut PgConnection, event: Event<'_>) -> sqlx::Result<()> {
    let metadata = match event.metadata {
        Value::Object(_) => event.metadata,
        _ => Value::Object(Default::default()),
    };
    sqlx::query(
        "INSERT INTO audit_events
            (document_id, recipient_id, user_id, actor_name, actor_email, action, ip, user_agent, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    )
    .bind(event.document_id)
    .bind(event.recipient_id.or(event.actor.recipient_id))
    .bind(event.actor.user_id)
    .bind(&event.actor.name)
    .bind(&event.actor.email)
    .bind(event.action)
    .bind(event.client.and_then(|c| c.ip.clone()))
    .bind(event.client.and_then(|c| c.user_agent.clone()))
    .bind(metadata)
    .execute(conn)
    .await?;
    Ok(())
}
