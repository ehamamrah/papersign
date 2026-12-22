//! The composition root: the only place that knows every module. It builds them,
//! connects the ports they define to the modules that implement them, merges their
//! routers and registers their job handlers.

mod http;
mod maintenance;

use std::sync::Arc;

use async_trait::async_trait;
use axum::Router;
use sqlx::{PgConnection, PgPool};
use tokio::sync::watch;

use crate::modules::accounts::{self, Accounts, Authenticator};
use crate::modules::documents::{self, DocumentEvents, OwnedDocuments, SigningDesk, SigningLinks};
use crate::modules::finalization::{self, FinalizeOnCompletion, SignedFileListener};
use crate::modules::notifications::{self, Composer, EmailTriggers};
use crate::modules::signing;
use crate::platform::{
    config::Config,
    jobs::{JobRegistry, Worker, WorkerSignal},
    mail,
    ratelimit::RateLimiter,
    storage::FileStorage,
};

pub struct App {
    pub router: Router,
    worker: Arc<Worker>,
    db: PgPool,
    limiter: Arc<RateLimiter>,
}

impl App {
    pub fn new(config: &Config, db: PgPool, storage: Arc<dyn FileStorage>) -> anyhow::Result<Self> {
        let limiter = Arc::new(RateLimiter::default());
        let signal = WorkerSignal::default();
        let links = SigningLinks::new(&config.secret_key, &config.app_url);
        let events = DocumentEvents::default()
            .subscribe(Arc::new(EmailTriggers))
            .subscribe(Arc::new(FinalizeOnCompletion));

        let accounts = accounts::router(Accounts::new(accounts::Deps {
            db: db.clone(),
            limiter: limiter.clone(),
            worker: signal.clone(),
            content: Arc::new(OwnedDocuments),
            invitations: Arc::new(EmailTriggers),
        }));
        let documents = documents::router(documents::Deps {
            db: db.clone(),
            auth: Authenticator::new(db.clone()),
            storage: storage.clone(),
            links: links.clone(),
            events: events.clone(),
            worker: signal.clone(),
            limiter: limiter.clone(),
        });
        let signing = signing::router(signing::Deps {
            db: db.clone(),
            desk: SigningDesk::new(db.clone(), links.clone(), events),
            storage: storage.clone(),
            worker: signal.clone(),
            limiter: limiter.clone(),
        });

        let jobs = notifications::register_jobs(
            JobRegistry::default(),
            notifications::Deps {
                db: db.clone(),
                mail: mail::transport(config.smtp.as_ref())?,
                composer: Arc::new(Composer::new(&config.mail_from, &config.app_url)?),
                links,
                storage: storage.clone(),
            },
        );
        let jobs = finalization::register_jobs(
            jobs,
            finalization::Deps {
                db: db.clone(),
                storage,
                listener: Arc::new(CompletionEmails),
                worker: signal.clone(),
            },
        );

        Ok(Self {
            router: http::serve(
                accounts.merge(documents).merge(signing),
                db.clone(),
                &config.cors_origins,
            ),
            worker: Arc::new(Worker::new(
                db.clone(),
                jobs,
                signal,
                config.job_concurrency,
            )),
            db,
            limiter,
        })
    }

    /// Starts the job worker and the housekeeping loop. The returned handle ends
    /// once `shutdown` is true and the running jobs have finished.
    pub fn spawn_background(
        &self,
        shutdown: &watch::Receiver<bool>,
    ) -> tokio::task::JoinHandle<()> {
        tokio::spawn(maintenance::run(
            self.db.clone(),
            self.limiter.clone(),
            shutdown.clone(),
        ));
        tokio::spawn(self.worker.clone().run(shutdown.clone()))
    }
}

/// Connects finalization to notifications, which don't know each other.
struct CompletionEmails;

#[async_trait]
impl SignedFileListener for CompletionEmails {
    async fn signed_file_ready(
        &self,
        conn: &mut PgConnection,
        document_id: i64,
        signer_ids: &[i64],
    ) -> anyhow::Result<()> {
        EmailTriggers
            .signed_file_ready(conn, document_id, signer_ids)
            .await
    }
}
