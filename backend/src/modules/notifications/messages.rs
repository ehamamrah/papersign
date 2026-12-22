//! Builds each email PaperSign sends.

use anyhow::Context;
use minijinja::context;

use super::composer::Composer;
use crate::{
    config::Config,
    models::{Document, Recipient},
    modules::accounts::User,
    platform::{
        mail::{Email, Mailbox},
        timefmt,
    },
};

/// Signed PDFs smaller than this are attached to the completion email.
const ATTACHMENT_LIMIT: usize = 10 * 1024 * 1024;

fn mailbox(name: &str, email: &str) -> anyhow::Result<Mailbox> {
    Ok(Mailbox::new(
        Some(name.to_string()),
        email
            .parse()
            .with_context(|| format!("invalid email address {email:?}"))?,
    ))
}

pub fn signing_request(
    composer: &Composer,
    config: &Config,
    document: &Document,
    owner: &User,
    recipient: &Recipient,
    reminder: bool,
) -> anyhow::Result<Email> {
    let (html, text) = composer.render(
        "signing_request",
        context! {
            recipient_name => &recipient.name,
            sender_name => &owner.name,
            sender_email => &owner.email,
            title => &document.title,
            message => &document.message,
            signing_url => recipient.signing_url(config),
            reminder => reminder,
            preheader => format!("{} sent you a document to sign", owner.name),
        },
    )?;
    let subject = if reminder {
        format!("Reminder: please sign \"{}\"", document.title)
    } else {
        format!("{} sent you \"{}\" to sign", owner.name, document.title)
    };
    Ok(Email {
        to: mailbox(&recipient.name, &recipient.email)?,
        from: composer.on_behalf_of(&owner.name),
        reply_to: Some(mailbox(&owner.name, &owner.email)?),
        subject,
        html,
        text,
        attachment: None,
    })
}

/// Plain values rather than rows: the document may be deleted before the job runs.
pub struct Cancellation<'a> {
    pub recipient_name: &'a str,
    pub recipient_email: &'a str,
    pub title: &'a str,
    pub sender_name: &'a str,
    pub sender_email: &'a str,
    pub reason: Option<&'a str>,
}

pub fn cancelled(composer: &Composer, c: Cancellation<'_>) -> anyhow::Result<Email> {
    let (html, text) = composer.render(
        "cancelled",
        context! {
            recipient_name => c.recipient_name,
            sender_name => c.sender_name,
            title => c.title,
            reason => c.reason,
        },
    )?;
    Ok(Email {
        to: mailbox(c.recipient_name, c.recipient_email)?,
        from: composer.on_behalf_of(c.sender_name),
        reply_to: Some(mailbox(c.sender_name, c.sender_email)?),
        subject: format!("\"{}\" has been cancelled", c.title),
        html,
        text,
        attachment: None,
    })
}

pub fn declined(
    composer: &Composer,
    document: &Document,
    owner: &User,
    recipient: &Recipient,
) -> anyhow::Result<Email> {
    let (html, text) = composer.render(
        "declined",
        context! {
            owner_name => &owner.name,
            recipient_name => &recipient.name,
            recipient_email => &recipient.email,
            title => &document.title,
            reason => &recipient.decline_reason,
        },
    )?;
    Ok(Email {
        to: mailbox(&owner.name, &owner.email)?,
        from: composer.default_from(),
        reply_to: Some(mailbox(&recipient.name, &recipient.email)?),
        subject: format!("{} declined to sign \"{}\"", recipient.name, document.title),
        html,
        text,
        attachment: None,
    })
}

/// Completion email to the owner (`recipient = None`) or to one signer.
pub fn completed(
    composer: &Composer,
    config: &Config,
    document: &Document,
    owner: &User,
    recipients: &[Recipient],
    recipient: Option<&Recipient>,
    signed_pdf: Vec<u8>,
) -> anyhow::Result<Email> {
    let attached = signed_pdf.len() < ATTACHMENT_LIMIT;
    let signers: Vec<minijinja::Value> = recipients
        .iter()
        .map(|r| {
            context! {
                name => &r.name,
                email => &r.email,
                signed_on => r.signed_at.map(timefmt::short_date).unwrap_or_default(),
            }
        })
        .collect();
    let (name, email, link, link_label) = match recipient {
        Some(r) => (
            r.name.as_str(),
            r.email.as_str(),
            r.signing_url(config),
            "View signed document",
        ),
        None => (
            owner.name.as_str(),
            owner.email.as_str(),
            config.app_url.clone(),
            "Open PaperSign",
        ),
    };
    let (html, text) = composer.render(
        "completed",
        context! {
            name => name,
            title => &document.title,
            signers => signers,
            attached => attached,
            link => link,
            link_label => link_label,
            sha256 => &document.signed_file_sha256,
        },
    )?;
    Ok(Email {
        to: mailbox(name, email)?,
        from: composer.default_from(),
        reply_to: recipient
            .map(|_| mailbox(&owner.name, &owner.email))
            .transpose()?,
        subject: format!(
            "Completed: \"{}\" has been signed by everyone",
            document.title
        ),
        html,
        text,
        attachment: attached.then(|| (document.signed_file_name(), signed_pdf)),
    })
}

pub fn welcome(
    composer: &Composer,
    user: &User,
    invited_by_name: &str,
    invited_by_email: &str,
) -> anyhow::Result<Email> {
    let (html, text) = composer.render(
        "welcome",
        context! {
            name => &user.name,
            email => &user.email,
            invited_by => invited_by_name,
        },
    )?;
    Ok(Email {
        to: mailbox(&user.name, &user.email)?,
        from: composer.default_from(),
        reply_to: Some(mailbox(invited_by_name, invited_by_email)?),
        subject: format!("{invited_by_name} added you to PaperSign"),
        html,
        text,
        attachment: None,
    })
}
