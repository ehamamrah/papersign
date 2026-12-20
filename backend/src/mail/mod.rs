//! Outgoing email: SMTP transport (lettre) and HTML + text templates (minijinja).

pub mod messages;

use anyhow::{Context, anyhow};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor,
    message::{Attachment, Mailbox, MultiPart, header::ContentType},
    transport::smtp::authentication::Credentials,
};
use minijinja::Environment;

use crate::config::{Config, SmtpSecurity};

/// A rendered email ready to send.
pub struct Email {
    pub to: Mailbox,
    pub from: Mailbox,
    pub reply_to: Option<Mailbox>,
    pub subject: String,
    pub html: String,
    pub text: String,
    pub attachment: Option<(String, Vec<u8>)>,
}

pub struct Mailer {
    transport: Option<AsyncSmtpTransport<Tokio1Executor>>,
    from: Mailbox,
    app_url: String,
    templates: Environment<'static>,
}

impl Mailer {
    pub fn new(config: &Config) -> anyhow::Result<Self> {
        let from: Mailbox = config
            .mail_from
            .parse()
            .with_context(|| format!("MAIL_FROM is not a valid address: {:?}", config.mail_from))?;

        let transport = match &config.smtp {
            None => {
                tracing::warn!("SMTP_HOST is not set: emails will be logged and dropped");
                None
            }
            Some(smtp) => {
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
                Some(builder.build())
            }
        };

        Ok(Self {
            transport,
            from,
            app_url: config.app_url.clone(),
            templates: templates()?,
        })
    }

    /// `"Jane Doe via PaperSign" <no-reply@example.com>` so recipients see who is asking.
    pub fn on_behalf_of(&self, name: &str) -> Mailbox {
        Mailbox::new(
            Some(format!("{name} via PaperSign")),
            self.from.email.clone(),
        )
    }

    pub fn default_from(&self) -> Mailbox {
        self.from.clone()
    }

    /// Renders `<name>.html` and `<name>.txt` with the shared context.
    pub fn render(&self, name: &str, ctx: minijinja::Value) -> anyhow::Result<(String, String)> {
        let app_host = self
            .app_url
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .to_string();
        let ctx = minijinja::context! { app_url => &self.app_url, app_host => app_host, ..ctx };
        let html = self
            .templates
            .get_template(&format!("{name}.html"))?
            .render(&ctx)?;
        let text = self
            .templates
            .get_template(&format!("{name}.txt"))?
            .render(&ctx)?;
        Ok((html, text))
    }

    pub async fn send(&self, email: Email) -> anyhow::Result<()> {
        let mut builder = Message::builder()
            .from(email.from)
            .to(email.to.clone())
            .subject(email.subject.clone());
        if let Some(reply_to) = email.reply_to {
            builder = builder.reply_to(reply_to);
        }
        let body = MultiPart::alternative_plain_html(email.text, email.html);
        let message = match email.attachment {
            Some((name, bytes)) => {
                builder.multipart(MultiPart::mixed().multipart(body).singlepart(
                    Attachment::new(name).body(bytes, ContentType::parse("application/pdf")?),
                ))
            }
            None => builder.multipart(body),
        }
        .map_err(|e| anyhow!("cannot build email: {e}"))?;

        match &self.transport {
            Some(transport) => {
                transport
                    .send(message)
                    .await
                    .map_err(|e| anyhow!("SMTP delivery failed: {e}"))?;
                tracing::info!(to = %email.to.email, subject = %email.subject, "email sent");
            }
            None => {
                tracing::info!(to = %email.to.email, subject = %email.subject, "email not sent (SMTP not configured)");
            }
        }
        Ok(())
    }
}

fn templates() -> anyhow::Result<Environment<'static>> {
    let mut env = Environment::new();
    // HTML-escape only what matters (`& < > " '`), leaving URLs readable.
    env.set_formatter(|out, state, value| {
        if *state.auto_escape() == minijinja::AutoEscape::Html
            && !value.is_safe()
            && !value.is_none()
        {
            out.write_str(&escape_html(&value.to_string()))
                .map_err(minijinja::Error::from)
        } else {
            minijinja::escape_formatter(out, state, value)
        }
    });
    // Escaped text with line breaks as <br>.
    env.add_filter("nl2br", |text: String| {
        minijinja::Value::from_safe_string(escape_html(&text).replace('\n', "<br>"))
    });
    macro_rules! add {
        ($($name:literal),* $(,)?) => {
            $( env.add_template($name, include_str!(concat!("templates/", $name)))?; )*
        };
    }
    add!(
        "layout.html",
        "layout.txt",
        "signing_request.html",
        "signing_request.txt",
        "cancelled.html",
        "cancelled.txt",
        "declined.html",
        "declined.txt",
        "completed.html",
        "completed.txt",
        "welcome.html",
        "welcome.txt",
    );
    Ok(env)
}

fn escape_html(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            c => escaped.push(c),
        }
    }
    escaped
}
