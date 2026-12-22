//! Signing links: `{APP_URL}/sign/{token}`.

use std::sync::Arc;

use super::domain::Recipient;
use crate::platform::crypto;

/// Derives each recipient's signing token. Tokens are recomputable by the server
/// (so owners can see links) and never stored in clear.
#[derive(Clone)]
pub struct SigningLinks {
    secret_key: Arc<[u8]>,
    app_url: Arc<str>,
}

impl SigningLinks {
    /// `app_url` is the public URL without a trailing slash.
    pub fn new(secret_key: &[u8], app_url: &str) -> Self {
        Self {
            secret_key: secret_key.into(),
            app_url: app_url.into(),
        }
    }

    /// `base64url(HMAC-SHA256(key, "recipient:{id}:" ++ salt))`
    pub(super) fn derive_token(&self, recipient_id: i64, salt: &[u8]) -> String {
        let scope = format!("recipient:{recipient_id}:");
        crypto::hmac_token(&self.secret_key, &[scope.as_bytes(), salt])
    }

    pub(super) fn token(&self, recipient: &Recipient) -> String {
        self.derive_token(recipient.id, &recipient.token_salt)
    }

    pub fn url(&self, recipient: &Recipient) -> String {
        format!("{}/sign/{}", self.app_url, self.token(recipient))
    }
}
