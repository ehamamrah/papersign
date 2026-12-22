//! Running jobs. The worker claims due jobs with `FOR UPDATE SKIP LOCKED`, runs up
//! to `concurrency` of them at once (so one slow SMTP server or a large PDF doesn't
//! hold up every other job), and retries failures with exponential backoff until
//! `max_attempts` is reached.

use std::{sync::Arc, time::Duration};

use sqlx::{FromRow, PgPool};
use tokio::{
    sync::{Semaphore, watch},
    task::JoinSet,
};

use super::{queue::WorkerSignal, registry::JobRegistry};

#[derive(FromRow)]
struct ClaimedJob {
    id: i64,
    kind: String,
    payload: serde_json::Value,
    attempts: i32,
    max_attempts: i32,
}

/// Locks are considered stale (worker crashed mid-job) after this long.
const STALE_LOCK_SECS: i64 = 15 * 60;

pub struct Worker {
    db: PgPool,
    registry: JobRegistry,
    signal: WorkerSignal,
    concurrency: usize,
}

impl Worker {
    pub fn new(
        db: PgPool,
        registry: JobRegistry,
        signal: WorkerSignal,
        concurrency: usize,
    ) -> Self {
        Self {
            db,
            registry,
            signal,
            concurrency,
        }
    }

    /// Runs until `shutdown` becomes true, then lets running jobs finish.
    pub async fn run(self: Arc<Self>, mut shutdown: watch::Receiver<bool>) {
        let concurrency = self.concurrency;
        tracing::info!(concurrency, "job worker started");
        let slots = Arc::new(Semaphore::new(concurrency));
        let mut running = JoinSet::new();
        loop {
            if *shutdown.borrow() {
                break;
            }
            while running.try_join_next().is_some() {}

            // Wait for a free slot before claiming, so a claimed job never sits idle.
            let slot = tokio::select! {
                slot = slots.clone().acquire_owned() => slot.expect("job semaphore is never closed"),
                _ = shutdown.changed() => continue,
            };
            match self.claim().await {
                Ok(Some(job)) => {
                    let worker = self.clone();
                    running.spawn(async move {
                        worker.run_one(job).await;
                        drop(slot);
                    });
                    continue;
                }
                Ok(None) => {}
                Err(err) => tracing::error!(error = ?err, "could not claim job"),
            }
            drop(slot);
            tokio::select! {
                _ = self.signal.woken() => {},
                _ = tokio::time::sleep(Duration::from_secs(2)) => {},
                _ = shutdown.changed() => {},
            }
        }
        tracing::info!(
            in_flight = running.len(),
            "job worker stopping, finishing running jobs"
        );
        while running.join_next().await.is_some() {}
        tracing::info!("job worker stopped");
    }

    async fn claim(&self) -> anyhow::Result<Option<ClaimedJob>> {
        let job = sqlx::query_as::<_, ClaimedJob>(
            "UPDATE jobs SET locked_at = now(), attempts = attempts + 1
         WHERE id = (
             SELECT id FROM jobs
             WHERE done_at IS NULL AND failed_at IS NULL AND run_at <= now()
               AND (locked_at IS NULL OR locked_at < now() - make_interval(secs => $1))
             ORDER BY run_at, id
             FOR UPDATE SKIP LOCKED
             LIMIT 1
         )
         RETURNING id, kind, payload, attempts, max_attempts",
        )
        .bind(STALE_LOCK_SECS as f64)
        .fetch_optional(&self.db)
        .await?;
        Ok(job)
    }

    async fn run_one(&self, job: ClaimedJob) {
        let result = self.registry.run(&job.kind, job.payload).await;
        let outcome = match result {
            Ok(()) => {
                tracing::info!(job_id = job.id, kind = %job.kind, "job done");
                sqlx::query("UPDATE jobs SET done_at = now(), locked_at = NULL, last_error = NULL WHERE id = $1")
                .bind(job.id)
                .execute(&self.db)
                .await
            }
            Err(err) => {
                let message = format!("{err:#}");
                if job.attempts >= job.max_attempts {
                    tracing::error!(job_id = job.id, kind = %job.kind, attempts = job.attempts, error = %message, "job failed permanently");
                    sqlx::query("UPDATE jobs SET failed_at = now(), locked_at = NULL, last_error = $2 WHERE id = $1")
                    .bind(job.id)
                    .bind(&message)
                    .execute(&self.db)
                    .await
                } else {
                    // 30s, 1m, 2m, 4m ... capped at one hour.
                    let delay = (15_i64 << job.attempts.clamp(1, 8)).min(3600);
                    tracing::warn!(job_id = job.id, kind = %job.kind, attempts = job.attempts, retry_in_secs = delay, error = %message, "job failed, will retry");
                    sqlx::query(
                        "UPDATE jobs SET locked_at = NULL, last_error = $2,
                     run_at = now() + make_interval(secs => $3) WHERE id = $1",
                    )
                    .bind(job.id)
                    .bind(&message)
                    .bind(delay as f64)
                    .execute(&self.db)
                    .await
                }
            }
        };
        if let Err(err) = outcome {
            tracing::error!(job_id = job.id, error = %err, "could not record job outcome");
        }
    }
}
