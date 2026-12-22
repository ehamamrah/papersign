//! Setup, sign-in and the current user's profile. Team management is in `team`.

use std::sync::Arc;

use sqlx::PgPool;

use super::{
    auth::{AuthUser, start_session},
    domain::User,
    password,
    ports::{InvitationNotifier, UserContent},
    repo,
};
use crate::platform::{
    db::is_unique_violation,
    error::{AppError, AppResult},
    http::client::ClientInfo,
    jobs::WorkerSignal,
    ratelimit::RateLimiter,
    validation::{Errors, JsonMap, opt_string, validate_email, validate_name},
};

/// What the accounts module needs to run.
#[derive(Clone)]
pub struct Deps {
    pub db: PgPool,
    pub limiter: Arc<RateLimiter>,
    pub worker: WorkerSignal,
    pub content: Arc<dyn UserContent>,
    pub invitations: Arc<dyn InvitationNotifier>,
}

#[derive(Clone)]
pub struct Accounts {
    pub(super) deps: Deps,
}

/// A signed-in user and the bearer token of the new session.
pub(super) struct SignedIn {
    pub token: String,
    pub user: User,
}

/// Name, email and password of an account to create.
pub(super) struct Credentials {
    pub name: String,
    pub email: String,
    pub password: String,
}

impl Credentials {
    /// Validates the three attributes, adding any problem to `errors`. The result
    /// is only meaningful when `errors` stays empty.
    pub fn parse(body: &JsonMap, errors: &mut Errors) -> Self {
        let name = opt_string(body, "name", "name", errors).flatten();
        let email = opt_string(body, "email", "email", errors).flatten();
        let password = opt_string(body, "password", "password", errors)
            .flatten()
            .unwrap_or_default();
        let name = validate_name(name.as_deref(), errors);
        let email = validate_email(email.as_deref(), errors);
        password::validate(&password, "password", errors);
        Self {
            name: name.unwrap_or_default(),
            email: email.unwrap_or_default(),
            password,
        }
    }
}

pub(super) fn email_taken(err: sqlx::Error) -> AppError {
    if is_unique_violation(&err) {
        AppError::invalid("email", "has already been taken")
    } else {
        err.into()
    }
}

impl Accounts {
    pub fn new(deps: Deps) -> Self {
        Self { deps }
    }

    pub(super) async fn needs_setup(&self) -> AppResult<bool> {
        Ok(!repo::any_user(&self.deps.db).await?)
    }

    /// First-run setup: creates the first admin while the instance has no users.
    pub(super) async fn set_up(&self, body: &JsonMap, client: &ClientInfo) -> AppResult<SignedIn> {
        let done = || AppError::forbidden("Setup has already been completed");
        let mut errors = Errors::new();
        let admin = Credentials::parse(body, &mut errors);

        // Cheap rejection once the instance is set up: no lock and no password hashing
        // for an unauthenticated caller.
        if !self.needs_setup().await? {
            return Err(done());
        }
        errors.into_result()?;
        // Hash before taking the lock so it is held for milliseconds, not the
        // duration of an Argon2 run.
        let hash = password::hash(admin.password).await?;

        let mut tx = self.deps.db.begin().await?;
        repo::lock_setup(&mut tx).await?;
        if repo::any_user(&mut *tx).await? {
            return Err(done());
        }
        let user = repo::insert(&mut *tx, &admin.name, &admin.email, &hash, "admin").await?;
        let token = start_session(&mut tx, user.id, client).await?;
        tx.commit().await?;

        tracing::info!(user_id = user.id, "first admin created");
        Ok(SignedIn { token, user })
    }

    /// `email` must be trimmed and lower-cased.
    pub(super) async fn log_in(
        &self,
        email: &str,
        password: String,
        client: &ClientInfo,
    ) -> AppResult<SignedIn> {
        let user = repo::find_by_email(&self.deps.db, email).await?;
        // Verify against a dummy hash for unknown emails so timing doesn't reveal them.
        let hash = user
            .as_ref()
            .map(|u| u.password_hash.clone())
            .unwrap_or_else(|| password::dummy_hash().to_string());
        let valid = password::verify(password, hash).await;

        match user {
            Some(user) if valid => {
                let mut conn = self.deps.db.acquire().await?;
                let token = start_session(&mut conn, user.id, client).await?;
                Ok(SignedIn { token, user })
            }
            _ => Err(AppError::Unauthorized("Invalid email or password".into())),
        }
    }

    pub(super) async fn log_out(&self, user: &AuthUser) -> AppResult<()> {
        Ok(repo::delete_session(&self.deps.db, user.session_id).await?)
    }

    /// Name, email and password of the current user. Changing email or password
    /// requires `current_password`; a password change signs out other sessions.
    pub(super) async fn update_profile(&self, auth: &AuthUser, body: &JsonMap) -> AppResult<User> {
        let mut errors = Errors::new();
        let user = &auth.user;

        let name = opt_string(body, "name", "name", &mut errors)
            .map(|n| validate_name(n.as_deref(), &mut errors));
        let email = opt_string(body, "email", "email", &mut errors)
            .map(|e| validate_email(e.as_deref(), &mut errors));
        let password = opt_string(body, "password", "password", &mut errors).flatten();
        if let Some(p) = &password {
            password::validate(p, "password", &mut errors);
        }
        let current = opt_string(body, "current_password", "current_password", &mut errors)
            .flatten()
            .unwrap_or_default();

        let changing_email = matches!(&email, Some(Some(e)) if *e != user.email.to_lowercase());
        let changing_password = password.is_some();
        if (changing_email || changing_password)
            && !password::verify(current, user.password_hash.clone()).await
        {
            errors.add("current_password", "is incorrect");
        }
        errors.into_result()?;

        let changes = repo::Changes {
            name: name.flatten(),
            email: email.flatten(),
            password_hash: password::hash_optional(password).await?,
            role: None,
        };
        let mut tx = self.deps.db.begin().await?;
        let updated = repo::update(&mut *tx, user.id, &changes)
            .await
            .map_err(email_taken)?;
        if changing_password {
            repo::delete_sessions_of(&mut *tx, user.id, Some(auth.session_id)).await?;
        }
        tx.commit().await?;
        Ok(updated)
    }
}
