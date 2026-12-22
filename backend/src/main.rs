/// SQL text assembled from compile-time constants only (column lists);
/// values are always passed as bind parameters.
macro_rules! sql {
    ($($t:tt)*) => {
        sqlx::AssertSqlSafe(format!($($t)*))
    };
}

mod app;
mod auth;
mod jobs;
mod models;
mod modules;
mod platform;
mod routes;
mod services;
mod state;

use platform::{
    config, crypto, db, error,
    http::{client, input},
    ratelimit, storage, timefmt,
};
use std::{net::SocketAddr, sync::Arc, time::Duration};

use anyhow::Context;
use tokio::sync::watch;
use tracing_subscriber::{EnvFilter, layer::SubscriberExt, util::SubscriberInitExt};

use crate::{
    config::Config, jobs::JobQueue, modules::notifications::composer::Composer,
    ratelimit::RateLimiter, state::AppState, storage::LocalStorage,
};

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    if std::env::args().nth(1).as_deref() == Some("healthcheck") {
        return healthcheck();
    }
    let config = Config::from_env()?;
    init_tracing(config.json_logs);
    tracing::info!(?config, "starting PaperSign backend");

    let db = db::connect(&config.database_url, config.db_max_connections).await?;
    tracing::info!("database ready, migrations applied");
    let storage = Arc::new(LocalStorage::new(config.storage_dir.clone()).await?);

    let composer = Composer::new(&config.mail_from, &config.app_url)?;
    let mail = platform::mail::transport(config.smtp.as_ref())?;
    let state = AppState {
        db,
        config: Arc::new(config),
        storage,
        limiter: Arc::new(RateLimiter::default()),
        jobs: JobQueue::default(),
        composer: Arc::new(composer),
        mail,
    };

    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    let worker = tokio::spawn(jobs::run_worker(state.clone(), shutdown_rx.clone()));
    tokio::spawn(jobs::run_maintenance(state.clone(), shutdown_rx.clone()));
    crypto::warm_up().await;

    let bind_addr = state.config.bind_addr;
    let router = app::router(state);
    let listener = tokio::net::TcpListener::bind(bind_addr)
        .await
        .with_context(|| format!("cannot listen on {bind_addr}"))?;
    tracing::info!(%bind_addr, "listening");

    axum::serve(
        listener,
        router.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown_signal())
    .await?;

    tracing::info!("HTTP server stopped, waiting for the job worker");
    let _ = shutdown_tx.send(true);
    let _ = tokio::time::timeout(Duration::from_secs(30), worker).await;
    tracing::info!("bye");
    Ok(())
}

fn init_tracing(json: bool) {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    let registry = tracing_subscriber::registry().with(filter);
    if json {
        registry
            .with(tracing_subscriber::fmt::layer().json().flatten_event(true))
            .init();
    } else {
        registry.with(tracing_subscriber::fmt::layer()).init();
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut s) => {
                s.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("shutdown signal received");
}

/// `papersign-backend healthcheck`: exits 0 when `GET /health` on the local
/// port answers 200 (used by the Docker HEALTHCHECK; the image has no curl).
fn healthcheck() -> anyhow::Result<()> {
    use std::io::{Read, Write};
    let port = std::env::var("BIND_ADDR")
        .ok()
        .and_then(|a| a.rsplit(':').next().map(str::to_string))
        .unwrap_or_else(|| "8000".into());
    let mut stream = std::net::TcpStream::connect(format!("127.0.0.1:{port}"))?;
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.write_all(b"GET /health HTTP/1.0\r\nHost: localhost\r\n\r\n")?;
    let mut response = String::new();
    stream.read_to_string(&mut response)?;
    if response.starts_with("HTTP/1.1 200") || response.starts_with("HTTP/1.0 200") {
        Ok(())
    } else {
        anyhow::bail!("unhealthy: {}", response.lines().next().unwrap_or_default())
    }
}
