//! Users, their sessions and the current user. Owns `users` and `sessions`.

mod auth;
mod domain;
mod http;
mod password;
mod ports;
mod repo;
mod service;
mod team;

use axum::Router;

pub use auth::{AuthUser, Authenticator};
pub use domain::{User, UserRef};
pub use ports::{InvitationNotifier, UserContent};
pub use repo::{delete_expired_sessions, find_user, get_user, user_refs};
pub use service::{Accounts, Deps};

pub fn router(accounts: Accounts) -> Router {
    http::router(accounts)
}

/// Prepares password hashing so the first login isn't slower than the others.
pub async fn warm_up() {
    password::warm_up().await;
}
