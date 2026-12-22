//! Putting jobs into the table.

use std::sync::Arc;

use anyhow::Context;
use serde::{Serialize, de::DeserializeOwned};
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use tokio::sync::Notify;

/// A kind of job and its payload. Both are stored, so rows queued by an older
/// version must keep decoding: don't rename a kind or a payload field.
pub trait Job: Serialize + DeserializeOwned + Send + Sync + 'static {
    const KIND: &'static str;
    const MAX_ATTEMPTS: i32;
}

/// The stored payload also carries the kind, as `{"kind": "...", ...}`.
fn payload<J: Job>(job: &J) -> anyhow::Result<Value> {
    let mut payload = serde_json::to_value(job)?;
    payload
        .as_object_mut()
        .context("a job payload must be a JSON object")?
        .insert("kind".into(), J::KIND.into());
    Ok(payload)
}

/// Inserts a job using the caller's transaction. Call `WorkerSignal::wake` after
/// committing it.
pub async fn enqueue<J: Job>(conn: &mut PgConnection, job: &J) -> anyhow::Result<()> {
    enqueue_many(conn, std::slice::from_ref(job)).await
}

/// Inserts several jobs with one statement (no per-job round trip).
pub async fn enqueue_many<J: Job>(conn: &mut PgConnection, jobs: &[J]) -> anyhow::Result<()> {
    if jobs.is_empty() {
        return Ok(());
    }
    let payloads = jobs.iter().map(payload).collect::<Result<Vec<_>, _>>()?;
    sqlx::query(
        "INSERT INTO jobs (kind, payload, max_attempts)
         SELECT $1, payload, $3 FROM UNNEST($2::jsonb[]) AS payload",
    )
    .bind(J::KIND)
    .bind(&payloads)
    .bind(J::MAX_ATTEMPTS)
    .execute(conn)
    .await
    .context("enqueue jobs")?;
    Ok(())
}

/// Wakes the worker right after a transaction that enqueued jobs is committed.
#[derive(Clone, Default)]
pub struct WorkerSignal {
    notify: Arc<Notify>,
}

impl WorkerSignal {
    /// Call after committing. Harmless when there is nothing to run.
    pub fn wake(&self) {
        self.notify.notify_one();
    }

    pub(super) async fn woken(&self) {
        self.notify.notified().await;
    }
}

/// Housekeeping: drops jobs that finished or failed long ago; returns how many.
pub async fn delete_finished(db: &PgPool) -> sqlx::Result<u64> {
    let done = sqlx::query("DELETE FROM jobs WHERE done_at < now() - interval '14 days'")
        .execute(db)
        .await?
        .rows_affected();
    let failed = sqlx::query("DELETE FROM jobs WHERE failed_at < now() - interval '90 days'")
        .execute(db)
        .await?
        .rows_affected();
    Ok(done + failed)
}
