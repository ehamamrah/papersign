//! The business modules. Allowed dependencies (checked by
//! `scripts/check-boundaries.sh`):
//!
//! ```text
//! accounts, audit              → platform
//! documents                    → accounts, audit
//! signing                      → documents, accounts, audit
//! finalization, notifications  → documents, accounts, audit
//! ```
//!
//! Always import another module as `crate::modules::<name>::…`, through what its
//! `mod.rs` re-exports.

pub mod accounts;
pub mod audit;
pub mod documents;
pub mod finalization;
pub mod notifications;
pub mod signing;
