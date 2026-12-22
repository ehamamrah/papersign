//! The audit trail: every state change records who did it, from where, and when.
//! Owns `audit_events`.

use serde::Serialize;
use serde_json::Value;
use sqlx::{FromRow, PgConnection, PgExecutor};
use time::OffsetDateTime;

use crate::platform::{http::client::ClientInfo, timefmt};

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

    pub fn user(id: i64, name: &str, email: &str) -> Self {
        Self {
            user_id: Some(id),
            name: Some(name.to_string()),
            email: Some(email.to_string()),
            ..Self::default()
        }
    }

    pub fn recipient(id: i64, name: &str, email: &str) -> Self {
        Self {
            recipient_id: Some(id),
            name: Some(name.to_string()),
            email: Some(email.to_string()),
            ..Self::default()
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

const COLUMNS: &str = "id, action, actor_name, actor_email, ip, user_agent, metadata, created_at";

/// A document's trail, oldest first.
pub async fn for_document(
    db: impl PgExecutor<'_>,
    document_id: i64,
) -> sqlx::Result<Vec<AuditEvent>> {
    sqlx::query_as::<_, AuditEvent>(sql!(
        "SELECT {COLUMNS} FROM audit_events WHERE document_id = $1 ORDER BY created_at, id"
    ))
    .bind(document_id)
    .fetch_all(db)
    .await
}

/// The contract's `AuditEvent` schema.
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
