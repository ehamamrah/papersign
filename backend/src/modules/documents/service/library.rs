//! The user's documents: listing, reading, editing the details and deleting.

use std::{collections::HashMap, sync::Arc};

use serde_json::{Value, json};
use sqlx::PgPool;

use super::{TITLE_MAX, load_json, lock_visible};
use crate::modules::accounts::{self, User, UserRef};
use crate::modules::audit::{self, AuditEvent};
use crate::modules::documents::{
    domain::{Document, Recipient},
    dto::{DocumentJson, DocumentSummaryJson},
    files,
    links::SigningLinks,
    repo::{documents, listing, recipients},
    status::DocumentStatus,
};
use crate::platform::{
    error::{AppError, AppResult},
    storage::FileStorage,
    validation::{Errors, JsonMap, opt_bool, opt_string},
};

#[derive(Clone)]
pub struct Library {
    pub(super) db: PgPool,
    pub(super) storage: Arc<dyn FileStorage>,
    pub(super) links: SigningLinks,
}

/// Which documents to list; see `GET /documents`.
pub struct ListRequest {
    pub everyone: bool,
    pub status: Option<DocumentStatus>,
    pub search: Option<String>,
    /// 1-based.
    pub page: i64,
    pub per_page: i64,
}

pub struct DocumentPage {
    pub items: Vec<DocumentSummaryJson>,
    pub total: i64,
    pub counts: serde_json::Map<String, Value>,
}

impl Library {
    pub fn new(db: PgPool, storage: Arc<dyn FileStorage>, links: SigningLinks) -> Self {
        Self { db, storage, links }
    }

    pub async fn list(&self, user: &User, request: ListRequest) -> AppResult<DocumentPage> {
        // Members only ever see their own documents, whatever they ask for.
        let see_all = user.is_admin() && request.everyone;
        let filter = listing::ListFilter {
            owner_id: (!see_all).then_some(user.id),
            status: request.status,
            search: request.search,
        };
        let offset = (request.page - 1).saturating_mul(request.per_page);
        let page = listing::page(&self.db, &filter, request.per_page, offset).await?;

        Ok(DocumentPage {
            items: self.summaries(&page.documents).await?,
            total: page.total,
            counts: DocumentStatus::ALL
                .iter()
                .map(|status| {
                    let count = page.counts.iter().find(|(s, _)| s == status.as_str());
                    (status.to_string(), json!(count.map_or(0, |(_, n)| *n)))
                })
                .collect(),
        })
    }

    /// Owners and recipients are loaded in two batched queries (no N+1), then
    /// joined in memory through hash maps.
    async fn summaries(&self, docs: &[Document]) -> AppResult<Vec<DocumentSummaryJson>> {
        let ids: Vec<i64> = docs.iter().map(|d| d.id).collect();
        let mut owner_ids: Vec<i64> = docs.iter().map(|d| d.owner_id).collect();
        owner_ids.sort_unstable();
        owner_ids.dedup();
        let (owners, recipients) = tokio::try_join!(
            accounts::user_refs(&self.db, &owner_ids),
            recipients::of_documents(&self.db, &ids),
        )?;
        let owners: HashMap<i64, UserRef> = owners.into_iter().map(|o| (o.id, o)).collect();
        let mut recipients_by_doc: HashMap<i64, Vec<Recipient>> = HashMap::new();
        for r in recipients {
            recipients_by_doc.entry(r.document_id).or_default().push(r);
        }

        Ok(docs
            .iter()
            .map(|d| {
                let owner = owners.get(&d.owner_id).cloned().unwrap_or(UserRef {
                    id: d.owner_id,
                    name: String::new(),
                    email: String::new(),
                });
                let recipients = recipients_by_doc
                    .get(&d.id)
                    .map(Vec::as_slice)
                    .unwrap_or_default();
                DocumentSummaryJson::new(d, owner, recipients, &self.links)
            })
            .collect())
    }

    /// A document the user can't see is reported as missing (404).
    pub async fn find(&self, user: &User, id: i64) -> AppResult<Document> {
        documents::find_visible(&self.db, user, id)
            .await?
            .ok_or_else(AppError::not_found)
    }

    pub async fn show(&self, user: &User, id: i64) -> AppResult<DocumentJson> {
        let doc = self.find(user, id).await?;
        let mut conn = self.db.acquire().await?;
        load_json(&mut conn, &self.links, doc.id).await
    }

    pub async fn audit_trail(&self, user: &User, id: i64) -> AppResult<Vec<AuditEvent>> {
        let doc = self.find(user, id).await?;
        Ok(audit::for_document(&self.db, doc.id).await?)
    }

    pub async fn update(&self, user: &User, id: i64, body: &JsonMap) -> AppResult<DocumentJson> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, id).await?;
        if !doc.status.is_editable() {
            return Err(AppError::invalid_state(
                "Only draft documents can be edited",
            ));
        }
        documents::update(&mut *tx, doc.id, &parse_changes(body)?).await?;
        let json = load_json(&mut tx, &self.links, doc.id).await?;
        tx.commit().await?;
        Ok(json)
    }

    pub async fn delete(&self, user: &User, id: i64) -> AppResult<()> {
        let mut tx = self.db.begin().await?;
        let doc = lock_visible(&mut tx, user, id).await?;
        if !doc.status.is_deletable() {
            return Err(AppError::invalid_state(
                "Only draft, declined or voided documents can be deleted",
            ));
        }
        documents::delete(&mut *tx, doc.id).await?;
        tx.commit().await?;
        files::delete_all(&*self.storage, doc.id).await;
        tracing::info!(document_id = doc.id, "document deleted");
        Ok(())
    }
}

fn parse_changes(body: &JsonMap) -> AppResult<documents::Changes> {
    let mut errors = Errors::new();
    let title = opt_string(body, "title", "title", &mut errors).map(|t| {
        let t = t.unwrap_or_default().trim().to_string();
        if t.is_empty() {
            errors.add("title", "can't be blank");
        } else if t.chars().count() > TITLE_MAX {
            errors.add("title", "is too long (maximum is 200 characters)");
        }
        t
    });
    let message = opt_string(body, "message", "message", &mut errors).map(|m| {
        let m = m.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
        if m.as_ref().is_some_and(|m| m.chars().count() > 2000) {
            errors.add("message", "is too long (maximum is 2000 characters)");
        }
        m
    });
    let sequential_signing = opt_bool(
        body,
        "sequential_signing",
        "sequential_signing",
        &mut errors,
    );
    errors.into_result()?;
    Ok(documents::Changes {
        title,
        message,
        sequential_signing,
    })
}
