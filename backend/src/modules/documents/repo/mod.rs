//! All SQL on `documents`, `recipients` and `fields`.
//!
//! Functions take any executor when one statement is enough, so callers choose
//! between the pool and their transaction; the ones that lock rows take a
//! connection because the lock only means something inside a transaction.

pub mod documents;
pub mod fields;
pub mod listing;
pub mod recipients;
