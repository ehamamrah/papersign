//! Public signing through the link in the email: showing the document, checking
//! what the recipient submits, signing and declining. Owns no table; `documents`
//! records the outcome through its `SigningDesk`.

mod http;
mod service;
mod session;
mod submission;

pub use http::{Deps, router};
