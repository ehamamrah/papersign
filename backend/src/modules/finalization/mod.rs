//! The signed PDF: once everyone has signed, a background job stamps the values,
//! appends the audit certificate and stores the file.

mod job;
mod pdf;

pub use job::{Deps, FinalizeOnCompletion, SignedFileListener, register_jobs};
