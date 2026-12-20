//! Builds the final signed PDF once every recipient has signed, stores it with
//! its SHA-256 and queues the completion emails.

use anyhow::Context;
use serde_json::json;

use crate::{
    crypto,
    jobs::Job,
    models::{AUDIT_COLUMNS, AuditEvent},
    pdf::{
        self,
        certificate::{CertificateData, EventInfo, SignerInfo},
        stamp::StampField,
    },
    services::{
        audit::{self, Actor},
        documents,
    },
    state::AppState,
    storage::Storage,
};

pub async fn run(state: &AppState, document_id: i64) -> anyhow::Result<()> {
    let mut conn = state.db.acquire().await?;
    let Some(document) = documents::get(&mut conn, document_id).await? else {
        return Ok(());
    };
    if document.status != "completed" || document.has_signed_file() {
        tracing::info!(document_id, status = %document.status, "finalize skipped");
        return Ok(());
    }
    let owner = documents::user(&mut conn, document.owner_id).await?;
    let recipients = documents::recipients(&mut conn, document.id).await?;
    let fields = documents::fields(&mut conn, document.id).await?;
    let events = sqlx::query_as::<_, AuditEvent>(sql!(
        "SELECT {AUDIT_COLUMNS} FROM audit_events WHERE document_id = $1 ORDER BY created_at, id"
    ))
    .bind(document.id)
    .fetch_all(&mut *conn)
    .await?;
    drop(conn);

    let original = state.storage.read(&document.original_path).await?;
    if crypto::sha256_hex(&original) != document.original_sha256 {
        anyhow::bail!(
            "original file of document {document_id} does not match its recorded SHA-256"
        );
    }

    let certificate = CertificateData {
        document_id: document.id,
        title: document.title.clone(),
        file_name: document.file_name.clone(),
        page_count: document.page_count,
        owner_name: owner.name.clone(),
        owner_email: owner.email.clone(),
        sent_at: document.sent_at,
        completed_at: document.completed_at,
        sequential: document.sequential_signing,
        original_sha256: document.original_sha256.clone(),
        signers: recipients
            .iter()
            .map(|r| SignerInfo {
                name: r.name.clone(),
                email: r.email.clone(),
                status: r.status.clone(),
                signing_order: r.signing_order,
                sent_at: r.sent_at,
                viewed_at: r.viewed_at,
                signed_at: r.signed_at,
                ip: r.signed_ip.clone(),
                user_agent: r.signed_user_agent.clone(),
            })
            .collect(),
        events: events
            .iter()
            .map(|e| EventInfo {
                at: e.created_at,
                action: e.action.clone(),
                actor_name: e.actor_name.clone(),
                actor_email: e.actor_email.clone(),
                ip: e.ip.clone(),
                metadata: e.metadata.clone(),
            })
            .collect(),
    };

    let started = std::time::Instant::now();
    let signed = tokio::task::spawn_blocking(move || {
        let stamps: Vec<StampField> = fields
            .iter()
            .filter_map(|f| {
                let value = f.value.as_deref().filter(|v| !v.is_empty())?;
                Some(StampField {
                    page: f.page as u32,
                    x: f.x,
                    y: f.y,
                    width: f.width,
                    height: f.height,
                    field_type: &f.field_type,
                    value,
                })
            })
            .collect();
        pdf::build_signed(&original, &stamps, &certificate)
    })
    .await
    .context("PDF task panicked")??;
    let sha256 = crypto::sha256_hex(&signed);
    let key = Storage::signed_key(document.id);
    state.storage.write(&key, &signed).await?;

    let mut tx = state.db.begin().await?;
    let Some(locked) = documents::lock(&mut tx, document.id).await? else {
        return Ok(());
    };
    if locked.has_signed_file() {
        return Ok(());
    }
    sqlx::query(
        "UPDATE documents SET signed_path = $2, signed_file_sha256 = $3, updated_at = now() WHERE id = $1",
    )
    .bind(document.id)
    .bind(&key)
    .bind(&sha256)
    .execute(&mut *tx)
    .await?;
    audit::log(
        &mut tx,
        audit::Event {
            document_id: document.id,
            action: "signed_file_generated",
            actor: &Actor::system(),
            recipient_id: None,
            client: None,
            metadata: json!({ "sha256": sha256, "byte_size": signed.len() }),
        },
    )
    .await?;
    state
        .jobs
        .enqueue(
            &mut tx,
            &Job::DocumentCompleted {
                document_id: document.id,
                recipient_id: None,
            },
        )
        .await?;
    for r in recipients.iter().filter(|r| r.is_signed()) {
        state
            .jobs
            .enqueue(
                &mut tx,
                &Job::DocumentCompleted {
                    document_id: document.id,
                    recipient_id: Some(r.id),
                },
            )
            .await?;
    }
    tx.commit().await?;
    state.jobs.wake();
    tracing::info!(
        document_id,
        bytes = signed.len(),
        elapsed_ms = started.elapsed().as_millis() as u64,
        "signed PDF generated"
    );
    Ok(())
}
