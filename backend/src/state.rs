use std::sync::Arc;

use sqlx::PgPool;

use crate::{
    config::Config, jobs::JobQueue, mail::Mailer, platform::storage::FileStorage,
    ratelimit::RateLimiter,
};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub storage: Arc<dyn FileStorage>,
    pub limiter: Arc<RateLimiter>,
    pub jobs: JobQueue,
    pub mailer: Arc<Mailer>,
}
