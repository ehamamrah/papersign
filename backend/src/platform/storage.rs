//! File storage behind a trait, so another backend (e.g. S3) can replace the
//! local filesystem. Keys are relative paths chosen by the module that owns the file.

use std::path::{Component, Path, PathBuf};

use anyhow::{Context, bail};
use async_trait::async_trait;
use tokio::io::{AsyncRead, AsyncWriteExt};

/// An open file, read sequentially, and its size in bytes.
pub struct StoredFile {
    pub reader: Box<dyn AsyncRead + Send + Unpin>,
    pub len: u64,
}

#[async_trait]
pub trait FileStorage: Send + Sync {
    /// Creates or replaces a file; readers never see a partial write.
    async fn write(&self, key: &str, bytes: &[u8]) -> anyhow::Result<()>;
    async fn read(&self, key: &str) -> anyhow::Result<Vec<u8>>;
    /// Opens a file for streaming.
    async fn open(&self, key: &str) -> anyhow::Result<StoredFile>;
    /// Deletes everything stored under `prefix/`; not an error when there is nothing.
    async fn delete_all(&self, prefix: &str) -> anyhow::Result<()>;
}

/// Files under `STORAGE_DIR`. Writes go to a temporary file that is fsynced and
/// renamed into place.
pub struct LocalStorage {
    root: PathBuf,
}

impl LocalStorage {
    pub async fn new(root: PathBuf) -> anyhow::Result<Self> {
        tokio::fs::create_dir_all(root.join("documents"))
            .await
            .with_context(|| format!("cannot create storage directory {}", root.display()))?;
        tokio::fs::create_dir_all(root.join("tmp")).await?;
        Ok(Self { root })
    }

    fn resolve(&self, key: &str) -> anyhow::Result<PathBuf> {
        let rel = Path::new(key);
        if rel.components().any(|c| !matches!(c, Component::Normal(_))) {
            bail!("invalid storage key {key:?}");
        }
        Ok(self.root.join(rel))
    }
}

#[async_trait]
impl FileStorage for LocalStorage {
    async fn write(&self, key: &str, bytes: &[u8]) -> anyhow::Result<()> {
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

    async fn read(&self, key: &str) -> anyhow::Result<Vec<u8>> {
        let path = self.resolve(key)?;
        tokio::fs::read(&path)
            .await
            .with_context(|| format!("cannot read {}", path.display()))
    }

    async fn open(&self, key: &str) -> anyhow::Result<StoredFile> {
        let path = self.resolve(key)?;
        let file = tokio::fs::File::open(&path)
            .await
            .with_context(|| format!("cannot open {}", path.display()))?;
        let len = file.metadata().await?.len();
        Ok(StoredFile {
            reader: Box::new(file),
            len,
        })
    }

    async fn delete_all(&self, prefix: &str) -> anyhow::Result<()> {
        let dir = self.resolve(prefix)?;
        match tokio::fs::remove_dir_all(&dir).await {
            Err(err) if err.kind() != std::io::ErrorKind::NotFound => Err(err.into()),
            _ => Ok(()),
        }
    }
}
