//! Durable background jobs stored in the `jobs` table (owned by this module).
//!
//! Jobs are enqueued inside the same transaction as the state change that needs
//! them, so nothing is lost on a crash or restart. What a job does is defined by
//! the module that registers a handler for it; nothing here knows any job kind.

mod queue;
mod registry;
mod worker;

pub use queue::{Job, WorkerSignal, delete_finished, enqueue, enqueue_many};
pub use registry::{JobHandler, JobRegistry};
pub use worker::Worker;
