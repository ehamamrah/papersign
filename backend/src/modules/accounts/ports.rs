//! What accounts needs from the rest of the application, implemented elsewhere so
//! this module depends on no other module. Both run inside the caller's
//! transaction: an error rolls everything back.

use async_trait::async_trait;
use sqlx::PgConnection;

use super::domain::User;

/// Things users own that must outlive them.
#[async_trait]
pub trait UserContent: Send + Sync {
    /// Moves everything `from` owns to `to`, before `from` is deleted.
    async fn reassign(&self, conn: &mut PgConnection, from: i64, to: i64) -> anyhow::Result<()>;
}

/// Tells new users about their account.
#[async_trait]
pub trait InvitationNotifier: Send + Sync {
    async fn user_invited(
        &self,
        conn: &mut PgConnection,
        user: &User,
        invited_by: &User,
    ) -> anyhow::Result<()>;
}
