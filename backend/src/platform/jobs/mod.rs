//! Durable background jobs.

use std::sync::Arc;

use tokio::sync::Notify;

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

    pub async fn woken(&self) {
        self.notify.notified().await;
    }
}
