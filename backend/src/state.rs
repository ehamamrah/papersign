use std::sync::Arc;

use sqlx::PgPool;

use crate::{
    config::Config, jobs::JobQueue, modules::accounts::Authenticator,
    modules::notifications::composer::Composer, platform::mail::MailTransport,
    platform::storage::FileStorage, ratelimit::RateLimiter,
};

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: Arc<Config>,
    pub storage: Arc<dyn FileStorage>,
    pub limiter: Arc<RateLimiter>,
    pub jobs: JobQueue,
    pub composer: Arc<Composer>,
    pub mail: Arc<dyn MailTransport>,
}

impl axum::extract::FromRef<AppState> for Authenticator {
    fn from_ref(state: &AppState) -> Self {
        Self::new(state.db.clone())
    }
}
