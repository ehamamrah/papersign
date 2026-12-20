use std::{net::SocketAddr, path::PathBuf};

use anyhow::{Context, bail};

/// How the SMTP connection is secured.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SmtpSecurity {
    None,
    StartTls,
    Tls,
}

#[derive(Debug, Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub password: Option<String>,
    pub security: SmtpSecurity,
}

#[derive(Clone)]
pub struct Config {
    pub database_url: String,
    /// Raw key bytes decoded from the hex `SECRET_KEY`.
    pub secret_key: Vec<u8>,
    /// Public URL without a trailing slash.
    pub app_url: String,
    pub bind_addr: SocketAddr,
    pub storage_dir: PathBuf,
    pub mail_from: String,
    /// `None` when `SMTP_HOST` is empty: emails are then logged and dropped.
    pub smtp: Option<SmtpConfig>,
    pub json_logs: bool,
    pub cors_origins: Vec<String>,
    /// Size of the PostgreSQL connection pool.
    pub db_max_connections: u32,
    /// How many background jobs (emails, PDF generation) run at the same time.
    pub job_concurrency: usize,
}

impl std::fmt::Debug for Config {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Config")
            .field("app_url", &self.app_url)
            .field("bind_addr", &self.bind_addr)
            .field("storage_dir", &self.storage_dir)
            .field("mail_from", &self.mail_from)
            .field("smtp_host", &self.smtp.as_ref().map(|s| &s.host))
            .field("db_max_connections", &self.db_max_connections)
            .field("job_concurrency", &self.job_concurrency)
            .finish_non_exhaustive()
    }
}

fn var(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let database_url = var("DATABASE_URL").context("DATABASE_URL must be set")?;

        let secret_hex = var("SECRET_KEY").context("SECRET_KEY must be set")?;
        if secret_hex.len() < 64 {
            bail!(
                "SECRET_KEY must be at least 64 hex characters (generate one with `openssl rand -hex 64`)"
            );
        }
        let secret_key = hex::decode(&secret_hex)
            .context("SECRET_KEY must be hex encoded (generate one with `openssl rand -hex 64`)")?;

        let app_url =
            var("APP_URL").context("APP_URL must be set, e.g. https://sign.example.com")?;
        if !(app_url.starts_with("http://") || app_url.starts_with("https://")) {
            bail!("APP_URL must start with http:// or https://");
        }
        let app_url = app_url.trim_end_matches('/').to_string();

        let bind_addr = var("BIND_ADDR")
            .unwrap_or_else(|| "0.0.0.0:8000".into())
            .parse()
            .context("BIND_ADDR must look like 0.0.0.0:8000")?;

        let storage_dir = PathBuf::from(var("STORAGE_DIR").unwrap_or_else(|| "/data".into()));
        let mail_from = var("MAIL_FROM").unwrap_or_else(|| "PaperSign <no-reply@localhost>".into());

        let smtp = match var("SMTP_HOST") {
            None => None,
            Some(host) => {
                let security = match var("SMTP_SECURITY").as_deref().unwrap_or("none") {
                    "none" => SmtpSecurity::None,
                    "starttls" => SmtpSecurity::StartTls,
                    "tls" => SmtpSecurity::Tls,
                    other => bail!("SMTP_SECURITY must be none, starttls or tls (got {other:?})"),
                };
                let default_port = match security {
                    SmtpSecurity::None => 25,
                    SmtpSecurity::StartTls => 587,
                    SmtpSecurity::Tls => 465,
                };
                let port = match var("SMTP_PORT") {
                    Some(p) => p.parse().context("SMTP_PORT must be a port number")?,
                    None => default_port,
                };
                Some(SmtpConfig {
                    host,
                    port,
                    username: var("SMTP_USERNAME"),
                    password: var("SMTP_PASSWORD"),
                    security,
                })
            }
        };

        let json_logs = match var("RUST_LOG_FORMAT").as_deref() {
            Some("json") => true,
            Some(_) => false,
            None => !cfg!(debug_assertions),
        };

        let cors_origins = match var("CORS_ALLOWED_ORIGINS") {
            Some(list) => list.split(',').map(|s| s.trim().to_string()).collect(),
            None if cfg!(debug_assertions) => vec!["http://localhost:3000".into()],
            None => vec![],
        };

        let db_max_connections = match var("DATABASE_MAX_CONNECTIONS") {
            Some(n) => n
                .parse::<u32>()
                .ok()
                .filter(|n| (2..=500).contains(n))
                .context("DATABASE_MAX_CONNECTIONS must be a number between 2 and 500")?,
            None => 20,
        };
        let job_concurrency = match var("JOB_CONCURRENCY") {
            Some(n) => n
                .parse::<usize>()
                .ok()
                .filter(|n| (1..=64).contains(n))
                .context("JOB_CONCURRENCY must be a number between 1 and 64")?,
            None => 4,
        };
        if job_concurrency as u32 >= db_max_connections {
            bail!("JOB_CONCURRENCY must be lower than DATABASE_MAX_CONNECTIONS");
        }

        Ok(Self {
            database_url,
            secret_key,
            app_url,
            bind_addr,
            storage_dir,
            mail_from,
            smtp,
            json_logs,
            cors_origins,
            db_max_connections,
            job_concurrency,
        })
    }
}
