//! Axum's `Path` and `Query`, answering with the contract's error envelope instead
//! of plain text when the input doesn't parse. Handlers use these, not axum's.

use axum::extract::FromRequestParts;

use crate::platform::error::AppError;

/// An id that isn't a number is a 404: it can never match a resource.
#[derive(FromRequestParts)]
#[from_request(via(axum::extract::Path), rejection(AppError))]
pub struct Path<T>(pub T);

/// A query string that can't be parsed is a 422.
#[derive(FromRequestParts)]
#[from_request(via(axum::extract::Query), rejection(AppError))]
pub struct Query<T>(pub T);
