//! Team management (admin only).

use super::{
    domain::User,
    password, repo,
    service::{Accounts, Credentials, email_taken},
};
use crate::platform::{
    error::{AppError, AppResult},
    validation::{Errors, JsonMap, opt_bool, opt_string, validate_email, validate_name},
};

fn validate_role(value: Option<Option<String>>, errors: &mut Errors) -> Option<String> {
    match value {
        None => None,
        Some(Some(role)) if role == "admin" || role == "member" => Some(role),
        Some(_) => {
            errors.add("role", "must be admin or member");
            None
        }
    }
}

/// The acting admin must still be an admin once the lock is held (they may
/// have been demoted or deleted by a request that committed just before).
fn ensure_still_admin(admins: &[i64], admin_id: i64) -> AppResult<()> {
    if admins.contains(&admin_id) {
        Ok(())
    } else {
        Err(AppError::forbidden("Only administrators can do that"))
    }
}

impl Accounts {
    pub(super) async fn users(&self) -> AppResult<Vec<User>> {
        Ok(repo::list(&self.deps.db).await?)
    }

    pub(super) async fn create_user(&self, admin: &User, body: &JsonMap) -> AppResult<User> {
        let mut errors = Errors::new();
        let new = Credentials::parse(body, &mut errors);
        // Unlike in an update, the role can't be left out.
        let role = opt_string(body, "role", "role", &mut errors).flatten();
        let role = validate_role(Some(role), &mut errors).unwrap_or_default();
        let welcome = opt_bool(
            body,
            "send_welcome_email",
            "send_welcome_email",
            &mut errors,
        )
        .unwrap_or(false);
        errors.into_result()?;

        let hash = password::hash(new.password).await?;
        let mut tx = self.deps.db.begin().await?;
        let user = repo::insert(&mut *tx, &new.name, &new.email, &hash, &role)
            .await
            .map_err(email_taken)?;
        if welcome {
            self.deps
                .invitations
                .user_invited(&mut tx, &user, admin)
                .await?;
        }
        tx.commit().await?;
        self.deps.worker.wake();
        Ok(user)
    }

    pub(super) async fn update_user(
        &self,
        admin: &User,
        id: i64,
        body: &JsonMap,
    ) -> AppResult<User> {
        let target = repo::find_user(&self.deps.db, id)
            .await?
            .ok_or_else(AppError::not_found)?;

        let mut errors = Errors::new();
        let name = opt_string(body, "name", "name", &mut errors)
            .map(|n| validate_name(n.as_deref(), &mut errors));
        let email = opt_string(body, "email", "email", &mut errors)
            .map(|e| validate_email(e.as_deref(), &mut errors));
        let password = opt_string(body, "password", "password", &mut errors)
            .flatten()
            .filter(|p| !p.is_empty());
        if let Some(p) = &password {
            password::validate(p, "password", &mut errors);
        }
        let role = validate_role(opt_string(body, "role", "role", &mut errors), &mut errors);

        if target.id == admin.id && role.as_deref().is_some_and(|r| r != "admin") {
            return Err(AppError::forbidden("You cannot remove your own admin role"));
        }
        errors.into_result()?;

        let changes = repo::Changes {
            name: name.flatten(),
            email: email.flatten(),
            password_hash: password::hash_optional(password).await?,
            role,
        };
        let mut tx = self.deps.db.begin().await?;
        if target.is_admin() && changes.role.as_deref() == Some("member") {
            let admins = repo::lock_admins(&mut tx).await?;
            ensure_still_admin(&admins, admin.id)?;
            if admins.iter().all(|&id| id == target.id) {
                return Err(AppError::forbidden(
                    "There must be at least one administrator",
                ));
            }
        }
        let user = repo::update(&mut *tx, id, &changes)
            .await
            .map_err(email_taken)?;
        // A password reset by an admin signs the user out everywhere.
        if changes.password_hash.is_some() && target.id != admin.id {
            repo::delete_sessions_of(&mut *tx, id, None).await?;
        }
        tx.commit().await?;
        Ok(user)
    }

    /// Deletes a member; what they own is kept and reassigned to the deleting admin.
    pub(super) async fn delete_user(&self, admin: &User, id: i64) -> AppResult<()> {
        if id == admin.id {
            return Err(AppError::forbidden("You cannot delete your own account"));
        }
        let mut tx = self.deps.db.begin().await?;
        // Taken before the target's row so concurrent deletions lock in the same order.
        let admins = repo::lock_admins(&mut tx).await?;
        ensure_still_admin(&admins, admin.id)?;
        if !repo::lock(&mut tx, id).await? {
            return Err(AppError::not_found());
        }
        self.deps.content.reassign(&mut tx, id, admin.id).await?;
        repo::delete(&mut *tx, id).await?;
        tx.commit().await?;
        tracing::info!(user_id = id, by = admin.id, "user deleted");
        Ok(())
    }
}
