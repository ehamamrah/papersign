//! Email delivery. What the emails say is not decided here.

use std::sync::Arc;

use anyhow::anyhow;
use async_trait::async_trait;
pub use lettre::message::Mailbox;
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Attachment, MultiPart, header::ContentType},
    transport::smtp::authentication::Credentials,
};

use crate::platform::config::{SmtpConfig, SmtpSecurity};

/// A rendered email ready to send.
pub struct Email {
    pub to: Mailbox,
    pub from: Mailbox,
    pub reply_to: Option<Mailbox>,
    pub subject: String,
    pub html: String,
    pub text: String,
    /// File name and PDF bytes.
    pub attachment: Option<(String, Vec<u8>)>,
}

#[async_trait]
pub trait MailTransport: Send + Sync {
    /// Returns once the email is accepted for delivery.
    async fn send(&self, email: Email) -> anyhow::Result<()>;
}

/// SMTP when it is configured, otherwise a transport that only logs.
pub fn transport(smtp: Option<&SmtpConfig>) -> anyhow::Result<Arc<dyn MailTransport>> {
    match smtp {
        Some(smtp) => Ok(Arc::new(SmtpTransport::new(smtp)?)),
        None => {
            tracing::warn!("SMTP_HOST is not set: emails will be logged and dropped");
            Ok(Arc::new(LogTransport))
        }
    }
}

struct SmtpTransport(AsyncSmtpTransport<Tokio1Executor>);

impl SmtpTransport {
    fn new(smtp: &SmtpConfig) -> anyhow::Result<Self> {
        let mut builder = match smtp.security {
            SmtpSecurity::None => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&smtp.host)
            }
            SmtpSecurity::StartTls => {
                AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&smtp.host)?
            }
            SmtpSecurity::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(&smtp.host)?,
        }
        .port(smtp.port)
        .timeout(Some(std::time::Duration::from_secs(30)));
        if let Some(username) = &smtp.username {
            builder = builder.credentials(Credentials::new(
                username.clone(),
                smtp.password.clone().unwrap_or_default(),
            ));
        }
        Ok(Self(builder.build()))
    }
}

#[async_trait]
impl MailTransport for SmtpTransport {
    async fn send(&self, email: Email) -> anyhow::Result<()> {
        let (to, subject) = (email.to.email.clone(), email.subject.clone());
        self.0
            .send(message(email)?)
            .await
            .map_err(|e| anyhow!("SMTP delivery failed: {e}"))?;
        tracing::info!(%to, %subject, "email sent");
        Ok(())
    }
}

struct LogTransport;

#[async_trait]
impl MailTransport for LogTransport {
    async fn send(&self, email: Email) -> anyhow::Result<()> {
        let (to, subject) = (email.to.email.clone(), email.subject.clone());
        // Built anyway, so an email that could never be sent still fails its job.
        message(email)?;
        tracing::info!(%to, %subject, "email not sent (SMTP not configured)");
        Ok(())
    }
}

fn message(email: Email) -> anyhow::Result<Message> {
    let mut builder = Message::builder()
        .from(email.from)
        .to(email.to)
        .subject(email.subject);
    if let Some(reply_to) = email.reply_to {
        builder = builder.reply_to(reply_to);
    }
    let body = MultiPart::alternative_plain_html(email.text, email.html);
    match email.attachment {
        Some((name, bytes)) => {
            builder.multipart(MultiPart::mixed().multipart(body).singlepart(
                Attachment::new(name).body(bytes, ContentType::parse("application/pdf")?),
            ))
        }
        None => builder.multipart(body),
    }
    .map_err(|e| anyhow!("cannot build email: {e}"))
}
