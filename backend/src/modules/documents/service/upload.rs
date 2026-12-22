//! Turning an uploaded PDF into a draft document.

use bytes::Bytes;
use serde_json::json;

use super::{TITLE_MAX, library::Library, load_json};
use crate::modules::accounts::User;
use crate::modules::audit;
use crate::modules::documents::{domain::user_actor, dto::DocumentJson, files, repo::documents};
use crate::platform::{
    crypto,
    error::{AppError, AppResult},
    http::client::ClientInfo,
    pdf,
};

pub const MAX_BYTES: usize = 20 * 1024 * 1024;

/// What the client sent. `Bytes` is kept as is: copying it into a Vec would double
/// peak memory per upload.
#[derive(Default)]
pub struct Upload {
    pub file: Option<Bytes>,
    pub file_name: Option<String>,
    pub title: Option<String>,
}

impl Upload {
    pub fn too_large() -> AppError {
        AppError::invalid("file", "must be at most 20 MB")
    }
}

impl Library {
    pub async fn upload(
        &self,
        user: &User,
        client: &ClientInfo,
        upload: Upload,
    ) -> AppResult<DocumentJson> {
        let Some(bytes) = upload.file else {
            return Err(AppError::invalid("file", "is required"));
        };
        if bytes.is_empty() {
            return Err(AppError::invalid("file", "must not be empty"));
        }
        if bytes.len() > MAX_BYTES {
            return Err(Upload::too_large());
        }
        let file_name = sanitize_file_name(upload.file_name.as_deref());
        let title = title_or_default(upload.title, &file_name)?;

        let (bytes, page_count) = tokio::task::spawn_blocking(move || {
            let result = pdf::inspect(&bytes);
            (bytes, result)
        })
        .await
        .map_err(anyhow::Error::from)?;
        let page_count = page_count.map_err(|m| AppError::invalid("file", m))?;

        let id = documents::next_id(&self.db).await?;
        let key = files::original_key(id);
        self.storage.write(&key, &bytes).await?;

        let new = documents::NewDocument {
            id,
            owner_id: user.id,
            title: &title,
            page_count: page_count as i32,
            file_name: &file_name,
            file_size: bytes.len() as i64,
            original_path: &key,
            original_sha256: &crypto::sha256_hex(&bytes),
        };
        if let Err(err) = self.record(user, client, &new).await {
            files::delete_all(&*self.storage, id).await;
            return Err(err);
        }

        let mut conn = self.db.acquire().await?;
        load_json(&mut conn, &self.links, id).await
    }

    async fn record(
        &self,
        user: &User,
        client: &ClientInfo,
        new: &documents::NewDocument<'_>,
    ) -> AppResult<()> {
        let mut tx = self.db.begin().await?;
        documents::insert(&mut *tx, new).await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: new.id,
                action: "document_created",
                actor: &user_actor(user),
                recipient_id: None,
                client: Some(client),
                metadata: json!({
                    "file_name": new.file_name,
                    "page_count": new.page_count,
                    "sha256": new.original_sha256,
                }),
            },
        )
        .await?;
        tx.commit().await?;
        Ok(())
    }
}

/// Keeps only the base name, without control characters, ending in `.pdf`.
fn sanitize_file_name(raw: Option<&str>) -> String {
    let base = raw
        .unwrap_or_default()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default();
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '"' | '<' | '>' | '|' | '?' | '*' | ':'))
        .take(200)
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    let name = if cleaned.is_empty() {
        "document.pdf".to_string()
    } else {
        cleaned
    };
    if name.to_lowercase().ends_with(".pdf") {
        name
    } else {
        format!("{name}.pdf")
    }
}

/// The given title, or the file name without its extension.
fn title_or_default(title: Option<String>, file_name: &str) -> AppResult<String> {
    let title = title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty());
    if let Some(title) = title {
        if title.chars().count() > TITLE_MAX {
            return Err(AppError::invalid(
                "title",
                "is too long (maximum is 200 characters)",
            ));
        }
        return Ok(title);
    }
    let stem = file_name
        .rsplit_once('.')
        .map_or(file_name, |(stem, _)| stem)
        .trim();
    if stem.is_empty() {
        Ok("Untitled document".to_string())
    } else {
        Ok(stem.chars().take(TITLE_MAX).collect())
    }
}
