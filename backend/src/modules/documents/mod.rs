//! Documents, their recipients and fields, and the status machine that takes them
//! from draft to completed. Owns `documents`, `recipients` and `fields`.

mod domain;
mod dto;
mod events;
mod facade;
mod field_input;
pub mod files;
mod http;
mod links;
mod repo;
mod service;
mod status;

pub use domain::{Document, Field, Recipient};
pub use dto::FieldJson;
pub use events::{DocumentEvent, DocumentEvents, DocumentSubscriber};
pub use facade::{
    OwnedDocuments, SignedFile, fields_of, find_document, find_recipient, recipients_of,
    record_signed_file,
};
pub use files::signed_key;
pub use http::{Deps, router};
pub use links::SigningLinks;
pub use service::{SigningDesk, Turn, TurnLock, parse_reason};
pub use status::{DocumentStatus, RecipientStatus, SigningBlock};
