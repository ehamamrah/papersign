//! Which handler runs which kind of job.

use std::{collections::HashMap, sync::Arc};

use anyhow::anyhow;
use async_trait::async_trait;
use futures_util::future::BoxFuture;
use serde_json::Value;

use super::queue::Job;

#[async_trait]
pub trait JobHandler: Send + Sync + 'static {
    type Job: Job;

    /// An error schedules a retry, so running twice must be safe.
    async fn run(&self, job: Self::Job) -> anyhow::Result<()>;
}

type Runner = Box<dyn Fn(Value) -> BoxFuture<'static, anyhow::Result<()>> + Send + Sync>;

#[derive(Default)]
pub struct JobRegistry {
    runners: HashMap<&'static str, Runner>,
}

impl JobRegistry {
    /// Panics when the kind already has a handler: that is a wiring mistake, caught at boot.
    pub fn register<H: JobHandler>(mut self, handler: H) -> Self {
        let kind = H::Job::KIND;
        let handler = Arc::new(handler);
        let runner: Runner = Box::new(move |payload| {
            let handler = handler.clone();
            Box::pin(async move {
                let job = serde_json::from_value(payload)
                    .map_err(|err| anyhow!("cannot decode {kind} job: {err}"))?;
                handler.run(job).await
            })
        });
        let replaced = self.runners.insert(kind, runner);
        assert!(replaced.is_none(), "two handlers for {kind} jobs");
        self
    }

    pub(super) async fn run(&self, kind: &str, payload: Value) -> anyhow::Result<()> {
        match self.runners.get(kind) {
            Some(runner) => runner(payload).await,
            None => Err(anyhow!("cannot run {kind} job: no handler for this kind")),
        }
    }
}
