//! Technical building blocks with no knowledge of the business. Nothing in here
//! may import from `crate::modules` or `crate::app`.

pub mod config;
pub mod crypto;
pub mod db;
pub mod error;
pub mod http;
#[allow(dead_code, unused_imports)] // replaces crate::jobs once the modules are wired
pub mod jobs;
pub mod mail;
pub mod pdf;
pub mod png_data_url;
pub mod ratelimit;
pub mod storage;
pub mod timefmt;
pub mod validation;
