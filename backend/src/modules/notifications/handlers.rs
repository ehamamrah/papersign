//! Sends the emails. Each handler reads what is true now, not what was true when
//! the job was queued, and quietly does nothing when its subject is gone.

use std::sync::Arc;

use anyhow::Context;
use async_trait::async_trait;
use serde_json::json;
use sqlx::PgPool;

use super::{
    composer::Composer,
    jobs::{DocumentCompleted, RecipientDeclined, SigningCancelled, SigningRequest, Welcome},
    messages,
};
use crate::modules::accounts;
use crate::modules::audit::{self, Actor};
use crate::modules::documents::{self, DocumentStatus, SigningLinks};
use crate::platform::{
    jobs::{JobHandler, JobRegistry},
    mail::MailTransport,
    storage::FileStorage,
};

/// What the notifications module needs to run.
#[derive(Clone)]
pub struct Deps {
    pub db: PgPool,
    pub mail: Arc<dyn MailTransport>,
    pub composer: Arc<Composer>,
    pub links: SigningLinks,
    pub storage: Arc<dyn FileStorage>,
}

pub fn register_jobs(registry: JobRegistry, deps: Deps) -> JobRegistry {
    registry
        .register(SendSigningRequest(deps.clone()))
        .register(SendCancellation {
            mail: deps.mail.clone(),
            composer: deps.composer.clone(),
        })
        .register(SendDeclined(deps.clone()))
        .register(SendCompleted(deps.clone()))
        .register(SendWelcome(deps))
}

struct SendSigningRequest(Deps);

#[async_trait]
impl JobHandler for SendSigningRequest {
    type Job = SigningRequest;

    async fn run(&self, job: SigningRequest) -> anyhow::Result<()> {
        let deps = &self.0;
        let recipient_id = job.recipient_id;
        let mut conn = deps.db.acquire().await?;
        let Some(recipient) = documents::find_recipient(&mut *conn, recipient_id).await? else {
            return Ok(()); // document deleted meanwhile
        };
        let document = documents::find_document(&mut *conn, recipient.document_id)
            .await?
            .context("document vanished")?;
        if document.status != DocumentStatus::Sent || !recipient.status.awaits_signature() {
            tracing::info!(
                recipient_id,
                "signing email skipped: no longer awaiting a signature"
            );
            return Ok(());
        }
        let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
        let email = messages::signing_request(
            &deps.composer,
            &document,
            &owner,
            &recipient,
            &deps.links.url(&recipient),
            job.reminder,
        )?;
        deps.mail.send(email).await?;
        if !job.reminder {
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
        Ok(())
    }
}

struct SendCancellation {
    mail: Arc<dyn MailTransport>,
    composer: Arc<Composer>,
}

#[async_trait]
impl JobHandler for SendCancellation {
    type Job = SigningCancelled;

    async fn run(&self, job: SigningCancelled) -> anyhow::Result<()> {
        self.mail
            .send(messages::cancelled(&self.composer, &job)?)
            .await
    }
}

struct SendDeclined(Deps);

#[async_trait]
impl JobHandler for SendDeclined {
    type Job = RecipientDeclined;

    async fn run(&self, job: RecipientDeclined) -> anyhow::Result<()> {
        let deps = &self.0;
        let mut conn = deps.db.acquire().await?;
        let Some(recipient) = documents::find_recipient(&mut *conn, job.recipient_id).await? else {
            return Ok(());
        };
        let document = documents::find_document(&mut *conn, recipient.document_id)
            .await?
            .context("document vanished")?;
        let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
        let email = messages::declined(&deps.composer, &document, &owner, &recipient)?;
        deps.mail.send(email).await
    }
}

struct SendCompleted(Deps);

#[async_trait]
impl JobHandler for SendCompleted {
    type Job = DocumentCompleted;

    async fn run(&self, job: DocumentCompleted) -> anyhow::Result<()> {
        let deps = &self.0;
        let mut conn = deps.db.acquire().await?;
        let Some(document) = documents::find_document(&mut *conn, job.document_id).await? else {
            return Ok(());
        };
        let Some(signed_path) = document.signed_path.as_deref() else {
            anyhow::bail!("signed PDF not generated yet");
        };
        let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
        let recipients = documents::recipients_of(&mut *conn, document.id).await?;
        let recipient = match job.recipient_id {
            Some(id) => match recipients.iter().find(|r| r.id == id) {
                Some(r) => Some(r),
                None => return Ok(()),
            },
            None => None,
        };
        // Reading the file and talking to the SMTP server don't need the connection.
        drop(conn);
        let to = match recipient {
            Some(r) => messages::CompletedTo::Signer {
                recipient: r,
                signing_url: deps.links.url(r),
            },
            None => messages::CompletedTo::Owner,
        };
        let pdf = deps.storage.read(signed_path).await?;
        let email = messages::completed(&deps.composer, &document, &owner, &recipients, to, pdf)?;
        deps.mail.send(email).await
    }
}

struct SendWelcome(Deps);

#[async_trait]
impl JobHandler for SendWelcome {
    type Job = Welcome;

    async fn run(&self, job: Welcome) -> anyhow::Result<()> {
        let deps = &self.0;
        let Some(user) = accounts::find_user(&deps.db, job.user_id).await? else {
            return Ok(());
        };
        let email = messages::welcome(
            &deps.composer,
            &user,
            &job.invited_by_name,
            &job.invited_by_email,
        )?;
        deps.mail.send(email).await
    }
}
