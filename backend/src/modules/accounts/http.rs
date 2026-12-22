//! `/setup`, `/auth`, `/profile` and `/users`.

use std::{sync::Arc, time::Duration};

use axum::{
    Router,
    extract::{FromRef, State},
    response::Response,
    routing::{delete, get, patch, post},
};
use serde_json::json;

use super::{
    auth::{AdminUser, AuthUser, Authenticator},
    domain::UserJson,
    service::{Accounts, SignedIn},
};
use crate::platform::{
    error::AppResult,
    http::{client::ClientInfo, created, data, extract::Path, input::JsonObject, no_content},
    ratelimit::RateLimiter,
    validation::{Errors, opt_string},
};

impl FromRef<Accounts> for Authenticator {
    fn from_ref(accounts: &Accounts) -> Self {
        Self::new(accounts.deps.db.clone())
    }
}

impl FromRef<Accounts> for Arc<RateLimiter> {
    fn from_ref(accounts: &Accounts) -> Self {
        accounts.deps.limiter.clone()
    }
}

pub(super) fn router(accounts: Accounts) -> Router {
    Router::new()
        .route("/setup", get(show_setup).post(set_up))
        .route("/auth/login", post(log_in))
        .route("/auth/logout", delete(log_out))
        .route("/auth/me", get(me))
        .route("/profile", patch(update_profile))
        .route("/users", get(list_users).post(create_user))
        .route("/users/{id}", patch(update_user).delete(delete_user))
        .with_state(accounts)
}

impl SignedIn {
    fn json(&self) -> serde_json::Value {
        json!({ "token": self.token, "user": UserJson::from(&self.user) })
    }
}

async fn show_setup(State(accounts): State<Accounts>) -> AppResult<Response> {
    Ok(data(
        json!({ "needs_setup": accounts.needs_setup().await? }),
    ))
}

async fn set_up(
    State(accounts): State<Accounts>,
    State(limiter): State<Arc<RateLimiter>>,
    client: ClientInfo,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    limiter.check(
        format!("setup:{}", client.ip.as_deref().unwrap_or("-")),
        10,
        Duration::from_secs(60),
    )?;
    Ok(created(accounts.set_up(&body, &client).await?.json()))
}

async fn log_in(
    State(accounts): State<Accounts>,
    State(limiter): State<Arc<RateLimiter>>,
    client: ClientInfo,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let ip = client.ip.as_deref().unwrap_or("-");
    limiter.check(format!("login:ip:{ip}"), 10, Duration::from_secs(180))?;

    // Values of the wrong type are treated as missing: the answer is the same 401.
    let mut ignored = Errors::new();
    let email = opt_string(&body, "email", "email", &mut ignored)
        .flatten()
        .map(|e| e.trim().to_lowercase())
        .unwrap_or_default();
    let password = opt_string(&body, "password", "password", &mut ignored)
        .flatten()
        .unwrap_or_default();
    if !email.is_empty() {
        limiter.check(
            format!("login:email:{email}"),
            20,
            Duration::from_secs(3600),
        )?;
    }
    Ok(data(
        accounts.log_in(&email, password, &client).await?.json(),
    ))
}

async fn log_out(State(accounts): State<Accounts>, user: AuthUser) -> AppResult<Response> {
    accounts.log_out(&user).await?;
    Ok(no_content())
}

async fn me(user: AuthUser) -> Response {
    data(UserJson::from(&user.user))
}

async fn update_profile(
    State(accounts): State<Accounts>,
    user: AuthUser,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let updated = accounts.update_profile(&user, &body).await?;
    Ok(data(UserJson::from(&updated)))
}

async fn list_users(State(accounts): State<Accounts>, _admin: AdminUser) -> AppResult<Response> {
    let users = accounts.users().await?;
    Ok(data(users.iter().map(UserJson::from).collect::<Vec<_>>()))
}

async fn create_user(
    State(accounts): State<Accounts>,
    AdminUser(admin): AdminUser,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let user = accounts.create_user(&admin, &body).await?;
    Ok(created(UserJson::from(&user)))
}

async fn update_user(
    State(accounts): State<Accounts>,
    AdminUser(admin): AdminUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let user = accounts.update_user(&admin, id, &body).await?;
    Ok(data(UserJson::from(&user)))
}

async fn delete_user(
    State(accounts): State<Accounts>,
    AdminUser(admin): AdminUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    accounts.delete_user(&admin, id).await?;
    Ok(no_content())
}
