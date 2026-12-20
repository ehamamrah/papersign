//! Durable background jobs stored in the `jobs` table.
//!
//! Jobs are enqueued inside the same transaction as the state change that needs
//! them, so nothing is lost on a crash or restart. A single tokio worker claims
//! due jobs with `FOR UPDATE SKIP LOCKED`, runs them and retries failures with
//! exponential backoff until `max_attempts` is reached.

use std::{sync::Arc, time::Duration};

use anyhow::Context;
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection};
use tokio::sync::{Notify, watch};

use crate::state::AppState;

/// A job's kind and payload, stored as JSON.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Job {
    Placeholder,
}

impl Job {
    fn kind(&self) -> &'static str {
        match self {
            Job::Placeholder => "placeholder",
        }
    }

    fn max_attempts(&self) -> i32 {
        8
    }
}

/// Wakes the worker right after a job is committed.
#[derive(Clone, Default)]
pub struct JobQueue {
    notify: Arc<Notify>,
}

impl JobQueue {
    /// Inserts a job using the caller's connection or transaction.
    pub async fn enqueue(&self, conn: &mut PgConnection, job: &Job) -> anyhow::Result<()> {
        sqlx::query("INSERT INTO jobs (kind, payload, max_attempts) VALUES ($1, $2, $3)")
            .bind(job.kind())
            .bind(serde_json::to_value(job)?)
            .bind(job.max_attempts())
            .execute(conn)
            .await
            .context("enqueue job")?;
        Ok(())
    }

    /// Call after committing the transaction that enqueued jobs.
    pub fn wake(&self) {
        self.notify.notify_one();
    }
}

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

pub async fn run_worker(state: AppState, mut shutdown: watch::Receiver<bool>) {
    tracing::info!("job worker started");
    loop {
        if *shutdown.borrow() {
            break;
        }
        match claim(&state).await {
            Ok(Some(job)) => {
                run_one(&state, job).await;
                continue;
            }
            Ok(None) => {}
            Err(err) => tracing::error!(error = ?err, "could not claim job"),
        }
        tokio::select! {
            _ = state.jobs.notify.notified() => {},
            _ = tokio::time::sleep(Duration::from_secs(2)) => {},
            _ = shutdown.changed() => {},
        }
    }
    tracing::info!("job worker stopped");
}

async fn claim(state: &AppState) -> anyhow::Result<Option<ClaimedJob>> {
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
    .fetch_optional(&state.db)
    .await?;
    Ok(job)
}

async fn run_one(state: &AppState, job: ClaimedJob) {
    let result = match serde_json::from_value::<Job>(job.payload.clone()) {
        Ok(parsed) => perform(state, parsed).await,
        Err(err) => Err(anyhow::anyhow!("cannot decode {} job: {err}", job.kind)),
    };

    let outcome = match result {
        Ok(()) => {
            tracing::info!(job_id = job.id, kind = %job.kind, "job done");
            sqlx::query("UPDATE jobs SET done_at = now(), locked_at = NULL, last_error = NULL WHERE id = $1")
                .bind(job.id)
                .execute(&state.db)
                .await
        }
        Err(err) => {
            let message = format!("{err:#}");
            if job.attempts >= job.max_attempts {
                tracing::error!(job_id = job.id, kind = %job.kind, attempts = job.attempts, error = %message, "job failed permanently");
                sqlx::query("UPDATE jobs SET failed_at = now(), locked_at = NULL, last_error = $2 WHERE id = $1")
                    .bind(job.id)
                    .bind(&message)
                    .execute(&state.db)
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
                .execute(&state.db)
                .await
            }
        }
    };
    if let Err(err) = outcome {
        tracing::error!(job_id = job.id, error = %err, "could not record job outcome");
    }
}

async fn perform(_state: &AppState, job: Job) -> anyhow::Result<()> {
    match job {
        Job::Placeholder => Ok(()),
    }
}
