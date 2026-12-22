//! Use cases, grouped by who needs them: the owner's library, preparing a draft,
//! moving a document through its lifecycle, and recipients signing.
//!
//! Methods take the raw JSON object where a missing document (404) or a wrong
//! status (409) must be reported before invalid input (422).

mod drafting;
mod library;
mod lifecycle;
mod signing;
mod upload;

use sqlx::PgConnection;

use super::{
    domain::Document,
    dto::DocumentJson,
    links::SigningLinks,
    repo::{documents, fields, recipients},
};
use crate::modules::accounts::{self, User};
use crate::platform::{
    error::{AppError, AppResult},
    validation::{Errors, JsonMap, opt_string},
};

pub use drafting::Drafting;
pub use library::{Library, ListRequest};
pub use lifecycle::Lifecycle;
pub use signing::{SigningDesk, Turn, TurnLock};
pub use upload::{MAX_BYTES as MAX_UPLOAD_BYTES, Upload};

const TITLE_MAX: usize = 200;

/// A document the user can't see is reported as missing (never 403), so its
/// existence isn't leaked.
async fn lock_visible(conn: &mut PgConnection, user: &User, id: i64) -> AppResult<Document> {
    documents::lock_visible(conn, user, id)
        .await?
        .ok_or_else(AppError::not_found)
}

/// The full `Document` schema.
async fn load_json(
    conn: &mut PgConnection,
    links: &SigningLinks,
    id: i64,
) -> AppResult<DocumentJson> {
    let document = documents::find(&mut *conn, id)
        .await?
        .ok_or_else(AppError::not_found)?;
    let owner = accounts::get_user(&mut *conn, document.owner_id).await?;
    let recipients = recipients::of_document(&mut *conn, id).await?;
    let fields = fields::of_document(&mut *conn, id).await?;
    Ok(DocumentJson::new(
        &document,
        (&owner).into(),
        &recipients,
        &fields,
        links,
    ))
}

/// The optional `reason` of a void or decline (≤ 500 characters).
pub fn parse_reason(body: &JsonMap) -> AppResult<Option<String>> {
    let mut errors = Errors::new();
    let reason = opt_string(body, "reason", "reason", &mut errors)
        .flatten()
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    if reason.as_ref().is_some_and(|r| r.chars().count() > 500) {
        errors.add("reason", "is too long (maximum is 500 characters)");
    }
    errors.into_result()?;
    Ok(reason)
}

/// Audit metadata for a void or decline.
fn reason_metadata(reason: Option<&str>) -> serde_json::Value {
    match reason {
        Some(reason) => serde_json::json!({ "reason": reason }),
        None => serde_json::json!({}),
    }
}
