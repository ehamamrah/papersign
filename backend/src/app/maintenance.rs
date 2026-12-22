use std::{sync::Arc, time::Duration};

use sqlx::PgPool;
use tokio::sync::watch;

use crate::modules::accounts;
use crate::platform::{jobs, ratelimit::RateLimiter};

/// Hourly housekeeping: drops expired sessions and old finished jobs so these
/// tables don't grow forever.
pub async fn run(db: PgPool, limiter: Arc<RateLimiter>, mut shutdown: watch::Receiver<bool>) {
    let mut tick = tokio::time::interval(Duration::from_secs(3600));
    loop {
        tokio::select! {
            _ = tick.tick() => {},
            _ = shutdown.changed() => break,
        }
        limiter.sweep();
        let result = purge(&db).await;
        match result {
            Ok((0, 0)) => {}
            Ok((sessions, jobs)) => tracing::info!(sessions, jobs, "maintenance: old rows removed"),
            Err(err) => tracing::warn!(error = ?err, "maintenance failed"),
        }
    }
}

async fn purge(db: &PgPool) -> sqlx::Result<(u64, u64)> {
    let sessions = accounts::delete_expired_sessions(db).await?;
    let jobs = jobs::delete_finished(db).await?;
    Ok((sessions, jobs))
}
