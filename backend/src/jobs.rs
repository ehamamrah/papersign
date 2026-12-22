//! Durable background jobs stored in the `jobs` table.
//!
//! Jobs are enqueued inside the same transaction as the state change that needs
//! them, so nothing is lost on a crash or restart. The worker claims due jobs with
//! `FOR UPDATE SKIP LOCKED`, runs up to `JOB_CONCURRENCY` of them at once (so one
//! slow SMTP server or a large PDF doesn't hold up every other email), and
//! retries failures with exponential backoff until `max_attempts` is reached.

use std::{sync::Arc, time::Duration};

use anyhow::Context;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use tokio::{
    sync::{Semaphore, watch},
    task::JoinSet,
};

use crate::{
    models::{RECIPIENT_COLUMNS, Recipient},
    modules::accounts::{self, InvitationNotifier, User, UserContent},
    modules::audit::{self, Actor},
    modules::notifications::messages,
    platform::jobs::WorkerSignal,
    services::documents,
    state::AppState,
};

/// A job's kind and payload, stored as JSON.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Job {
    /// Signing link to a recipient (initial request or reminder).
    SigningRequest { recipient_id: i64, reminder: bool },
    /// Tells a recipient a voided document no longer needs their signature.
    SigningCancelled {
        recipient_name: String,
        recipient_email: String,
        title: String,
        sender_name: String,
        sender_email: String,
        reason: Option<String>,
    },
    /// Tells the owner a recipient declined.
    RecipientDeclined { recipient_id: i64 },
    /// Completion email with the signed PDF, to the owner (`None`) or a signer.
    DocumentCompleted {
        document_id: i64,
        recipient_id: Option<i64>,
    },
    Welcome {
        user_id: i64,
        invited_by_name: String,
        invited_by_email: String,
    },
    /// Stamps field values, appends the audit certificate and stores the signed PDF.
    FinalizeDocument { document_id: i64 },
}

impl Job {
    fn kind(&self) -> &'static str {
        match self {
            Job::SigningRequest { .. } => "signing_request",
            Job::SigningCancelled { .. } => "signing_cancelled",
            Job::RecipientDeclined { .. } => "recipient_declined",
            Job::DocumentCompleted { .. } => "document_completed",
            Job::Welcome { .. } => "welcome",
            Job::FinalizeDocument { .. } => "finalize_document",
        }
    }

    fn max_attempts(&self) -> i32 {
        match self {
            Job::FinalizeDocument { .. } => 5,
            _ => 8,
        }
    }
}

/// Wakes the worker right after a job is committed.
#[derive(Clone, Default)]
pub struct JobQueue {
    pub signal: WorkerSignal,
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

    /// Inserts several jobs with one statement (no per-job round trip).
    pub async fn enqueue_many(&self, conn: &mut PgConnection, jobs: &[Job]) -> anyhow::Result<()> {
        if jobs.is_empty() {
            return Ok(());
        }
        let kinds: Vec<&str> = jobs.iter().map(Job::kind).collect();
        let payloads = jobs
            .iter()
            .map(serde_json::to_value)
            .collect::<Result<Vec<_>, _>>()?;
        let max_attempts: Vec<i32> = jobs.iter().map(Job::max_attempts).collect();
        sqlx::query(
            "INSERT INTO jobs (kind, payload, max_attempts)
             SELECT * FROM UNNEST($1::text[], $2::jsonb[], $3::int4[])",
        )
        .bind(&kinds)
        .bind(&payloads)
        .bind(&max_attempts)
        .execute(conn)
        .await
        .context("enqueue jobs")?;
        Ok(())
    }

    /// Call after committing the transaction that enqueued jobs.
    pub fn wake(&self) {
        self.signal.wake();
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
    let concurrency = state.config.job_concurrency;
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
        match claim(&state).await {
            Ok(Some(job)) => {
                let state = state.clone();
                running.spawn(async move {
                    run_one(&state, job).await;
                    drop(slot);
                });
                continue;
            }
            Ok(None) => {}
            Err(err) => tracing::error!(error = ?err, "could not claim job"),
        }
        drop(slot);
        tokio::select! {
            _ = state.jobs.signal.woken() => {},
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

/// Hourly housekeeping: drops expired sessions and old finished jobs so these
/// tables don't grow forever.
pub async fn run_maintenance(state: AppState, mut shutdown: watch::Receiver<bool>) {
    let mut tick = tokio::time::interval(Duration::from_secs(3600));
    loop {
        tokio::select! {
            _ = tick.tick() => {},
            _ = shutdown.changed() => break,
        }
        state.limiter.sweep();
        let result = async {
            let sessions = accounts::delete_expired_sessions(&state.db).await?;
            let done = sqlx::query("DELETE FROM jobs WHERE done_at < now() - interval '14 days'")
                .execute(&state.db)
                .await?
                .rows_affected();
            let failed =
                sqlx::query("DELETE FROM jobs WHERE failed_at < now() - interval '90 days'")
                    .execute(&state.db)
                    .await?
                    .rows_affected();
            anyhow::Ok((sessions, done + failed))
        }
        .await;
        match result {
            Ok((0, 0)) => {}
            Ok((sessions, jobs)) => tracing::info!(sessions, jobs, "maintenance: old rows removed"),
            Err(err) => tracing::warn!(error = ?err, "maintenance failed"),
        }
    }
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

async fn perform(state: &AppState, job: Job) -> anyhow::Result<()> {
    if let Job::FinalizeDocument { document_id } = job {
        return crate::services::finalize::run(state, document_id).await;
    }
    let (composer, mail) = (&state.composer, &state.mail);
    let config = &state.config;
    let mut conn = state.db.acquire().await?;
    match job {
        Job::SigningRequest {
            recipient_id,
            reminder,
        } => {
            let Some(recipient) = find_recipient(&mut conn, recipient_id).await? else {
                return Ok(()); // document deleted meanwhile
            };
            let document = documents::get(&mut conn, recipient.document_id)
                .await?
                .context("document vanished")?;
            if document.status != "sent" || !recipient.awaiting_signature() {
                tracing::info!(
                    recipient_id,
                    "signing email skipped: no longer awaiting a signature"
                );
                return Ok(());
            }
            let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
            let email = messages::signing_request(
                composer, config, &document, &owner, &recipient, reminder,
            )?;
            mail.send(email).await?;
            if !reminder {
                audit::log(
                    &mut conn,
                    audit::Event {
                        document_id: document.id,
                        action: "email_sent",
                        actor: &Actor::system(),
                        recipient_id: Some(recipient.id),
                        client: None,
                        metadata: json!({
                            "kind": "signing_request",
                            "recipient_name": recipient.name,
                            "recipient_email": recipient.email,
                        }),
                    },
                )
                .await?;
            }
        }
        Job::SigningCancelled {
            recipient_name,
            recipient_email,
            title,
            sender_name,
            sender_email,
            reason,
        } => {
            let email = messages::cancelled(
                composer,
                messages::Cancellation {
                    recipient_name: &recipient_name,
                    recipient_email: &recipient_email,
                    title: &title,
                    sender_name: &sender_name,
                    sender_email: &sender_email,
                    reason: reason.as_deref(),
                },
            )?;
            mail.send(email).await?;
        }
        Job::RecipientDeclined { recipient_id } => {
            let Some(recipient) = find_recipient(&mut conn, recipient_id).await? else {
                return Ok(());
            };
            let document = documents::get(&mut conn, recipient.document_id)
                .await?
                .context("document vanished")?;
            let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
            mail.send(messages::declined(composer, &document, &owner, &recipient)?)
                .await?;
        }
        Job::DocumentCompleted {
            document_id,
            recipient_id,
        } => {
            let Some(document) = documents::get(&mut conn, document_id).await? else {
                return Ok(());
            };
            let Some(signed_path) = document.signed_path.clone() else {
                anyhow::bail!("signed PDF not generated yet");
            };
            let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
            let recipients = documents::recipients(&mut conn, document.id).await?;
            let recipient = match recipient_id {
                Some(id) => match recipients.iter().find(|r| r.id == id) {
                    Some(r) => Some(r),
                    None => return Ok(()),
                },
                None => None,
            };
            drop(conn);
            let pdf = state.storage.read(&signed_path).await?;
            let email = messages::completed(
                composer,
                config,
                &document,
                &owner,
                &recipients,
                recipient,
                pdf,
            )?;
            mail.send(email).await?;
        }
        Job::Welcome {
            user_id,
            invited_by_name,
            invited_by_email,
        } => {
            let user = accounts::find_user(&mut *conn, user_id).await?;
            if let Some(user) = user {
                mail.send(messages::welcome(
                    composer,
                    &user,
                    &invited_by_name,
                    &invited_by_email,
                )?)
                .await?;
            }
        }
        Job::FinalizeDocument { .. } => unreachable!("handled above"),
    }
    Ok(())
}

async fn find_recipient(conn: &mut PgConnection, id: i64) -> sqlx::Result<Option<Recipient>> {
    sqlx::query_as::<_, Recipient>(sql!(
        "SELECT {RECIPIENT_COLUMNS} FROM recipients WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(conn)
    .await
}

#[async_trait::async_trait]
impl InvitationNotifier for JobQueue {
    async fn user_invited(
        &self,
        conn: &mut PgConnection,
        user: &User,
        invited_by: &User,
    ) -> anyhow::Result<()> {
        let job = Job::Welcome {
            user_id: user.id,
            invited_by_name: invited_by.name.clone(),
            invited_by_email: invited_by.email.clone(),
        };
        self.enqueue(conn, &job).await
    }
}

pub struct OwnedDocuments;

#[async_trait::async_trait]
impl UserContent for OwnedDocuments {
    async fn reassign(&self, conn: &mut PgConnection, from: i64, to: i64) -> anyhow::Result<()> {
        sqlx::query("UPDATE documents SET owner_id = $2, updated_at = now() WHERE owner_id = $1")
            .bind(from)
            .bind(to)
            .execute(conn)
            .await?;
        Ok(())
    }
}
