use std::sync::Arc;

use anyhow::Context;
use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use sqlx::{PgConnection, PgPool};

use super::pdf::{
    self,
    certificate::{CertificateData, EventInfo, SignerInfo},
    stamp::StampField,
};
use crate::modules::accounts::{self, User};
use crate::modules::audit::{self, AuditEvent};
use crate::modules::documents::{
    self, Document, DocumentEvent, DocumentStatus, DocumentSubscriber, Field, Recipient, SignedFile,
};
use crate::platform::{
    crypto,
    jobs::{Job, JobHandler, JobRegistry, WorkerSignal, enqueue},
    storage::FileStorage,
};

/// Stamps field values, appends the audit certificate and stores the signed PDF.
#[derive(Serialize, Deserialize)]
struct FinalizeDocument {
    document_id: i64,
}

impl Job for FinalizeDocument {
    const KIND: &'static str = "finalize_document";
    const MAX_ATTEMPTS: i32 = 5;
}

/// Queues the job when a document completes, in the same transaction.
pub struct FinalizeOnCompletion;

#[async_trait]
impl DocumentSubscriber for FinalizeOnCompletion {
    async fn on_event(
        &self,
        conn: &mut PgConnection,
        event: &DocumentEvent<'_>,
    ) -> anyhow::Result<()> {
        if let DocumentEvent::Completed { document_id } = *event {
            enqueue(conn, &FinalizeDocument { document_id }).await?;
        }
        Ok(())
    }
}

/// Told that a signed PDF is available, inside the transaction that records it.
#[async_trait]
pub trait SignedFileListener: Send + Sync {
    async fn signed_file_ready(
        &self,
        conn: &mut PgConnection,
        document_id: i64,
        signer_ids: &[i64],
    ) -> anyhow::Result<()>;
}

/// What the finalization module needs to run.
pub struct Deps {
    pub db: PgPool,
    pub storage: Arc<dyn FileStorage>,
    pub listener: Arc<dyn SignedFileListener>,
    pub worker: WorkerSignal,
}

pub fn register_jobs(registry: JobRegistry, deps: Deps) -> JobRegistry {
    registry.register(Finalizer(deps))
}

struct Finalizer(Deps);

#[async_trait]
impl JobHandler for Finalizer {
    type Job = FinalizeDocument;

    async fn run(&self, job: FinalizeDocument) -> anyhow::Result<()> {
        let deps = &self.0;
        let document_id = job.document_id;
        let Some(source) = self.load(document_id).await? else {
            return Ok(());
        };
        let original = deps.storage.read(&source.document.original_path).await?;
        if crypto::sha256_hex(&original) != source.document.original_sha256 {
            anyhow::bail!(
                "original file of document {document_id} does not match its recorded SHA-256"
            );
        }

        let started = std::time::Instant::now();
        let signer_ids: Vec<i64> = source
            .recipients
            .iter()
            .filter(|r| r.is_signed())
            .map(|r| r.id)
            .collect();
        let signed = tokio::task::spawn_blocking(move || source.build_pdf(&original))
            .await
            .context("PDF task panicked")??;
        let sha256 = crypto::sha256_hex(&signed);
        let key = documents::signed_key(document_id);
        deps.storage.write(&key, &signed).await?;

        let mut tx = deps.db.begin().await?;
        let file = SignedFile {
            key: &key,
            sha256: &sha256,
            byte_size: signed.len(),
        };
        if !documents::record_signed_file(&mut tx, document_id, &file).await? {
            return Ok(());
        }
        deps.listener
            .signed_file_ready(&mut tx, document_id, &signer_ids)
            .await?;
        tx.commit().await?;
        deps.worker.wake();
        tracing::info!(
            document_id,
            bytes = signed.len(),
            elapsed_ms = started.elapsed().as_millis() as u64,
            "signed PDF generated"
        );
        Ok(())
    }
}

impl Finalizer {
    /// `None` when there is nothing to do: deleted, not completed, or done already.
    async fn load(&self, document_id: i64) -> anyhow::Result<Option<Source>> {
        let mut conn = self.0.db.acquire().await?;
        let Some(document) = documents::find_document(&mut *conn, document_id).await? else {
            return Ok(None);
        };
        if document.status != DocumentStatus::Completed || document.has_signed_file() {
            tracing::info!(document_id, status = %document.status, "finalize skipped");
            return Ok(None);
        }
        Ok(Some(Source {
            owner: accounts::get_user(&mut *conn, document.owner_id).await?,
            recipients: documents::recipients_of(&mut *conn, document.id).await?,
            fields: documents::fields_of(&mut *conn, document.id).await?,
            events: audit::for_document(&mut *conn, document.id).await?,
            document,
        }))
    }
}

/// Everything that ends up in the signed PDF besides the original file.
struct Source {
    document: Document,
    owner: User,
    recipients: Vec<Recipient>,
    fields: Vec<Field>,
    events: Vec<AuditEvent>,
}

impl Source {
    /// CPU-bound: run on the blocking pool.
    fn build_pdf(self, original: &[u8]) -> anyhow::Result<Vec<u8>> {
        let stamps: Vec<StampField> = self
            .fields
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
        let certificate = certificate(self.document, self.owner, self.recipients, self.events);
        pdf::build_signed(original, &stamps, &certificate)
    }
}

fn certificate(
    document: Document,
    owner: User,
    recipients: Vec<Recipient>,
    events: Vec<AuditEvent>,
) -> CertificateData {
    CertificateData {
        document_id: document.id,
        title: document.title,
        file_name: document.file_name,
        page_count: document.page_count,
        owner_name: owner.name,
        owner_email: owner.email,
        sent_at: document.sent_at,
        completed_at: document.completed_at,
        sequential: document.sequential_signing,
        original_sha256: document.original_sha256,
        signers: recipients
            .into_iter()
            .map(|r| SignerInfo {
                name: r.name,
                email: r.email,
                status: r.status,
                signing_order: r.signing_order,
                sent_at: r.sent_at,
                viewed_at: r.viewed_at,
                signed_at: r.signed_at,
                ip: r.signed_ip,
                user_agent: r.signed_user_agent,
            })
            .collect(),
        events: events
            .into_iter()
            .map(|e| EventInfo {
                at: e.created_at,
                action: e.action,
                actor_name: e.actor_name,
                actor_email: e.actor_email,
                ip: e.ip,
                metadata: e.metadata,
            })
            .collect(),
    }
}
