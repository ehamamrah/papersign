//! Files on the local filesystem under `STORAGE_DIR`, one folder per document:
//! `documents/<id>/original.pdf` and `documents/<id>/signed.pdf`.
//! Writes go to a temporary file that is fsynced and renamed into place.

use std::path::{Component, Path, PathBuf};

use anyhow::{Context, bail};
use tokio::io::AsyncWriteExt;

#[derive(Clone)]
pub struct Storage {
    root: PathBuf,
}

impl Storage {
    pub async fn new(root: PathBuf) -> anyhow::Result<Self> {
        tokio::fs::create_dir_all(root.join("documents"))
            .await
            .with_context(|| format!("cannot create storage directory {}", root.display()))?;
        tokio::fs::create_dir_all(root.join("tmp")).await?;
        Ok(Self { root })
    }

    pub fn original_key(document_id: i64) -> String {
        format!("documents/{document_id}/original.pdf")
    }

    pub fn signed_key(document_id: i64) -> String {
        format!("documents/{document_id}/signed.pdf")
    }

    fn resolve(&self, key: &str) -> anyhow::Result<PathBuf> {
        let rel = Path::new(key);
        if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
            bail!("invalid storage key {key:?}");
        }
        Ok(self.root.join(rel))
    }

    pub async fn write(&self, key: &str, bytes: &[u8]) -> anyhow::Result<()> {
        let path = self.resolve(key)?;
        let dir = path.parent().context("storage key without parent")?;
        tokio::fs::create_dir_all(dir).await?;
        let tmp = self
            .root
            .join("tmp")
            .join(format!("{}.part", uuid::Uuid::new_v4()));
        let result = async {
            let mut file = tokio::fs::File::create(&tmp).await?;
            file.write_all(bytes).await?;
            file.sync_all().await?;
            drop(file);
            tokio::fs::rename(&tmp, &path).await?;
            anyhow::Ok(())
        }
        .await;
        if result.is_err() {
            let _ = tokio::fs::remove_file(&tmp).await;
        }
        result.with_context(|| format!("cannot write {}", path.display()))
    }

    pub async fn read(&self, key: &str) -> anyhow::Result<Vec<u8>> {
        let path = self.resolve(key)?;
        tokio::fs::read(&path)
            .await
            .with_context(|| format!("cannot read {}", path.display()))
    }

    /// Opens a stored file for streaming; returns it with its size in bytes.
    pub async fn open(&self, key: &str) -> anyhow::Result<(tokio::fs::File, u64)> {
        let path = self.resolve(key)?;
        let file = tokio::fs::File::open(&path)
            .await
            .with_context(|| format!("cannot open {}", path.display()))?;
        let len = file.metadata().await?.len();
        Ok((file, len))
    }

    /// Removes a document's folder (best effort).
    pub async fn delete_document(&self, document_id: i64) {
        let dir = self.root.join(format!("documents/{document_id}"));
        if let Err(err) = tokio::fs::remove_dir_all(&dir).await
            && err.kind() != std::io::ErrorKind::NotFound
        {
            tracing::warn!(document_id, error = %err, "could not remove document files");
        }
    }
}
