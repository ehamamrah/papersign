//! Preparing a draft: its recipients and fields.

use std::collections::HashSet;

use sqlx::{PgPool, Postgres, Transaction};

use super::lock_visible;
use crate::modules::accounts::User;
use crate::modules::documents::{
    domain::{Document, Recipient},
    dto::{FieldJson, RecipientJson, fields_json},
    field_input,
    links::SigningLinks,
    repo::{documents, fields, recipients},
};
use crate::platform::{
    crypto,
    db::is_unique_violation,
    error::{AppError, AppResult},
    validation::{Errors, JsonMap, as_i64, opt_string, validate_email, validate_name},
};

#[derive(Clone)]
pub struct Drafting {
    db: PgPool,
    links: SigningLinks,
}

fn ensure_recipients_editable(doc: &Document) -> AppResult<()> {
    if doc.status.is_editable() {
        Ok(())
    } else {
        Err(AppError::invalid_state(
            "Recipients can only be changed while the document is a draft",
        ))
    }
}

fn duplicate_email(err: sqlx::Error) -> AppError {
    if is_unique_violation(&err) {
        AppError::invalid("email", "is already a recipient of this document")
    } else {
        err.into()
    }
}

fn parse_signing_order(body: &JsonMap, errors: &mut Errors) -> Option<i32> {
    match body.get("signing_order")? {
        serde_json::Value::Null => Some(1),
        v => match as_i64(v) {
            Some(n) if (1..=100).contains(&n) => Some(n as i32),
            Some(_) => {
                errors.add("signing_order", "must be between 1 and 100");
                None
            }
            None => {
                errors.add("signing_order", "must be an integer");
                None
            }
        },
    }
}

impl Drafting {
    pub fn new(db: PgPool, links: SigningLinks) -> Self {
        Self { db, links }
    }

    pub async fn add_recipient(
        &self,
        user: &User,
        document_id: i64,
        body: &JsonMap,
    ) -> AppResult<RecipientJson> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, document_id).await?;
        ensure_recipients_editable(&doc)?;

        let mut errors = Errors::new();
        let name = opt_string(body, "name", "name", &mut errors).flatten();
        let email = opt_string(body, "email", "email", &mut errors).flatten();
        let name = validate_name(name.as_deref(), &mut errors);
        let email = validate_email(email.as_deref(), &mut errors);
        let signing_order = parse_signing_order(body, &mut errors).unwrap_or(1);
        errors.into_result()?;

        let id = recipients::next_id(&mut *tx).await?;
        let salt = crypto::random_bytes::<32>();
        let token = self.links.derive_token(id, &salt);
        let recipient = recipients::insert(
            &mut *tx,
            &recipients::NewRecipient {
                id,
                document_id: doc.id,
                name: &name.unwrap_or_default(),
                email: &email.unwrap_or_default(),
                signing_order,
                token_salt: &salt,
                token_digest: &crypto::sha256(token.as_bytes()),
            },
        )
        .await
        .map_err(duplicate_email)?;
        self.finish(tx, doc.id).await?;
        Ok(RecipientJson::new(&recipient, &self.links))
    }

    pub async fn update_recipient(
        &self,
        user: &User,
        document_id: i64,
        id: i64,
        body: &JsonMap,
    ) -> AppResult<RecipientJson> {
        let (mut tx, doc, recipient) = self.open_recipient(user, document_id, id).await?;

        let mut errors = Errors::new();
        let name = opt_string(body, "name", "name", &mut errors)
            .map(|n| validate_name(n.as_deref(), &mut errors));
        let email = opt_string(body, "email", "email", &mut errors)
            .map(|e| validate_email(e.as_deref(), &mut errors));
        let signing_order = parse_signing_order(body, &mut errors);
        errors.into_result()?;

        let changes = recipients::Changes {
            name: name.flatten(),
            email: email.flatten(),
            signing_order,
        };
        let updated = recipients::update(&mut *tx, recipient.id, &changes)
            .await
            .map_err(duplicate_email)?;
        self.finish(tx, doc.id).await?;
        Ok(RecipientJson::new(&updated, &self.links))
    }

    /// Removes a recipient from a draft; their fields go with them (FK cascade).
    pub async fn remove_recipient(&self, user: &User, document_id: i64, id: i64) -> AppResult<()> {
        let (mut tx, doc, recipient) = self.open_recipient(user, document_id, id).await?;
        recipients::delete(&mut *tx, recipient.id).await?;
        self.finish(tx, doc.id).await
    }

    /// Replaces the whole field set of a draft.
    pub async fn replace_fields(
        &self,
        user: &User,
        document_id: i64,
        body: &JsonMap,
    ) -> AppResult<Vec<FieldJson>> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, document_id).await?;
        if !doc.status.is_editable() {
            return Err(AppError::invalid_state(
                "Fields can only be changed while the document is a draft",
            ));
        }
        let entries = field_input::entries(body)?;
        let recipients = recipients::of_document(&mut *tx, doc.id).await?;
        let existing = fields::of_document(&mut *tx, doc.id).await?;
        let new_fields = field_input::parse(
            entries,
            &field_input::Allowed {
                recipient_ids: recipients.iter().map(|r| r.id).collect::<HashSet<_>>(),
                field_ids: existing.iter().map(|f| f.id).collect::<HashSet<_>>(),
                page_count: doc.page_count,
            },
        )?;
        fields::replace(&mut tx, doc.id, &new_fields).await?;
        documents::touch(&mut *tx, doc.id).await?;
        let fields = fields::of_document(&mut *tx, doc.id).await?;
        tx.commit().await?;
        Ok(fields_json(&fields, &recipients))
    }

    /// Starts a change to one recipient, with the document locked. A recipient that
    /// isn't there (404) is reported before a document that isn't a draft (409).
    async fn open_recipient(
        &self,
        user: &User,
        document_id: i64,
        id: i64,
    ) -> AppResult<(Transaction<'static, Postgres>, Document, Recipient)> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, document_id).await?;
        let recipient = recipients::find_in_document(&mut *tx, doc.id, id)
            .await?
            .ok_or_else(AppError::not_found)?;
        ensure_recipients_editable(&doc)?;
        Ok((tx, doc, recipient))
    }

    async fn finish(
        &self,
        mut tx: Transaction<'static, Postgres>,
        document_id: i64,
    ) -> AppResult<()> {
        documents::touch(&mut *tx, document_id).await?;
        tx.commit().await?;
        Ok(())
    }
}
