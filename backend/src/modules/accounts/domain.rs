use serde::Serialize;
use sqlx::FromRow;
use time::OffsetDateTime;

use crate::platform::timefmt;

#[derive(Debug, Clone, FromRow)]
pub struct User {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub(super) password_hash: String,
    pub(super) role: String,
    pub(super) created_at: OffsetDateTime,
}

impl User {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }
}

/// The public face of a user, shown to other people (e.g. as a document's owner).
#[derive(Debug, Clone, Serialize, FromRow)]
pub struct UserRef {
    pub id: i64,
    pub name: String,
    pub email: String,
}

impl From<&User> for UserRef {
    fn from(user: &User) -> Self {
        Self {
            id: user.id,
            name: user.name.clone(),
            email: user.email.clone(),
        }
    }
}

/// The contract's `User` schema.
#[derive(Serialize)]
pub(super) struct UserJson {
    id: i64,
    name: String,
    email: String,
    role: String,
    #[serde(with = "timefmt")]
    created_at: OffsetDateTime,
}

impl From<&User> for UserJson {
    fn from(u: &User) -> Self {
        Self {
            id: u.id,
            name: u.name.clone(),
            email: u.email.clone(),
            role: u.role.clone(),
            created_at: u.created_at,
        }
    }
}
