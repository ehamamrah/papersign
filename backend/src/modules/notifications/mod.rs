//! Every email PaperSign sends: when (triggers), how it is delivered later
//! (handlers) and what it says (messages, templates).

mod composer;
mod handlers;
mod jobs;
mod messages;
mod triggers;

pub use composer::Composer;
pub use handlers::{Deps, register_jobs};
pub use triggers::EmailTriggers;
