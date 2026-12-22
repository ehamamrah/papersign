//! The filtered, paginated document list.

use sqlx::{PgPool, Postgres, QueryBuilder};

use super::documents::COLUMNS;
use crate::modules::documents::{domain::Document, status::DocumentStatus};

/// `WHERE` clause of the document list. Built per request so each variant gets
/// its own plan: catch-all predicates such as `($1 OR owner_id = $2)` stop
/// PostgreSQL from using the owner/status/trigram indexes once it switches to a
/// generic plan for the prepared statement.
#[derive(Clone)]
pub struct ListFilter {
    /// Only this owner's documents.
    pub owner_id: Option<i64>,
    pub status: Option<DocumentStatus>,
    /// Text to find in the title or in a recipient's name or email.
    pub search: Option<String>,
}

impl ListFilter {
    fn push_where(&self, qb: &mut QueryBuilder<Postgres>) {
        qb.push(" WHERE TRUE");
        if let Some(owner_id) = self.owner_id {
            qb.push(" AND d.owner_id = ").push_bind(owner_id);
        }
        if let Some(status) = self.status {
            qb.push(" AND d.status = ").push_bind(status.as_str());
        }
        if let Some(search) = &self.search {
            let pattern = like_pattern(search);
            // A UNION of two index-friendly lookups rather than `title ILIKE … OR
            // EXISTS (…)`, which forces a per-row subplan over every document.
            qb.push(" AND d.id IN (SELECT id FROM documents WHERE title ILIKE ")
                .push_bind(pattern.clone())
                .push(" UNION SELECT document_id FROM recipients WHERE name ILIKE ")
                .push_bind(pattern.clone())
                .push(" OR email ILIKE ")
                .push_bind(pattern)
                .push(")");
        }
    }
}

/// Matches `q` literally anywhere in the text (`ILIKE` wildcards are escaped).
fn like_pattern(q: &str) -> String {
    let escaped = q
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

/// `"a, b"` → `"d.a, d.b"`.
fn prefixed_columns(alias: &str, columns: &str) -> String {
    columns
        .split(',')
        .map(|c| format!("{alias}.{}", c.trim()))
        .collect::<Vec<_>>()
        .join(", ")
}

pub struct Page {
    pub documents: Vec<Document>,
    /// Matching documents on all pages.
    pub total: i64,
    /// Documents per status, whatever the status and search filters.
    pub counts: Vec<(String, i64)>,
}

/// Newest first.
pub async fn page(db: &PgPool, filter: &ListFilter, limit: i64, offset: i64) -> sqlx::Result<Page> {
    // The three reads are independent: run them concurrently on the pool.
    let mut counts_query =
        QueryBuilder::<Postgres>::new("SELECT status, count(*) FROM documents d");
    ListFilter {
        owner_id: filter.owner_id,
        status: None,
        search: None,
    }
    .push_where(&mut counts_query);
    counts_query.push(" GROUP BY status");

    let mut total_query = QueryBuilder::<Postgres>::new("SELECT count(*) FROM documents d");
    filter.push_where(&mut total_query);

    let mut page_query = QueryBuilder::<Postgres>::new(format!(
        "SELECT {} FROM documents d",
        prefixed_columns("d", COLUMNS)
    ));
    filter.push_where(&mut page_query);
    page_query
        .push(" ORDER BY d.created_at DESC, d.id DESC LIMIT ")
        .push_bind(limit)
        .push(" OFFSET ")
        .push_bind(offset);

    let (counts, total, documents) = tokio::try_join!(
        counts_query.build_query_as::<(String, i64)>().fetch_all(db),
        total_query.build_query_scalar::<i64>().fetch_one(db),
        page_query.build_query_as::<Document>().fetch_all(db),
    )?;
    Ok(Page {
        documents,
        total,
        counts,
    })
}
