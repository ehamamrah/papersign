//! Password rules and Argon2id hashing.

use argon2::{
    Argon2,
    password_hash::{PasswordHasher, PasswordVerifier, phc::PasswordHash},
};

use crate::platform::{crypto::random_token, validation::Errors};

pub fn validate(value: &str, attr: &str, errors: &mut Errors) {
    let len = value.chars().count();
    if len < 8 {
        errors.add(attr, "is too short (minimum is 8 characters)");
    } else if len > 128 {
        errors.add(attr, "is too long (maximum is 128 characters)");
    }
}

fn hash_blocking(password: &str) -> anyhow::Result<String> {
    Argon2::default()
        .hash_password(password.as_bytes())
        .map(|h| h.to_string())
        .map_err(|e| anyhow::anyhow!("password hashing failed: {e}"))
}

fn verify_blocking(password: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

/// Argon2 is deliberately slow and memory hungry (~19 MiB per hash), so the
/// number of hashes computed at once is capped. Without the cap a burst of login
/// attempts spawns one blocking thread per request and exhausts memory.
fn hash_slots() -> &'static tokio::sync::Semaphore {
    use std::sync::OnceLock;
    static SLOTS: OnceLock<tokio::sync::Semaphore> = OnceLock::new();
    SLOTS.get_or_init(|| {
        let cpus = std::thread::available_parallelism().map_or(2, |n| n.get());
        tokio::sync::Semaphore::new(cpus.max(2))
    })
}

/// Hash/verify run on the blocking pool, at most `hash_slots` at a time.
pub async fn hash(password: String) -> anyhow::Result<String> {
    let _slot = hash_slots().acquire().await?;
    tokio::task::spawn_blocking(move || hash_blocking(&password)).await?
}

pub async fn verify(password: String, hash: String) -> bool {
    let Ok(_slot) = hash_slots().acquire().await else {
        return false;
    };
    tokio::task::spawn_blocking(move || verify_blocking(&password, &hash))
        .await
        .unwrap_or(false)
}

pub async fn hash_optional(password: Option<String>) -> anyhow::Result<Option<String>> {
    match password {
        Some(password) => hash(password).await.map(Some),
        None => Ok(None),
    }
}

/// A valid hash of a random password, used to keep login timing uniform when the
/// email is unknown. Computed once by `warm_up` at startup.
pub fn dummy_hash() -> &'static str {
    use std::sync::OnceLock;
    static HASH: OnceLock<String> = OnceLock::new();
    HASH.get_or_init(|| hash_blocking(&random_token()).unwrap_or_default())
}

/// Computes `dummy_hash` on the blocking pool so the first login with an unknown
/// email doesn't stall an async worker thread.
pub async fn warm_up() {
    let _ = tokio::task::spawn_blocking(dummy_hash).await;
}
