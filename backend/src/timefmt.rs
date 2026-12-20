//! RFC 3339 UTC timestamps (`2026-12-20T10:00:00Z`) for API output.

use serde::Serializer;
use time::{OffsetDateTime, UtcOffset, format_description::FormatItem, macros::format_description};

const FORMAT: &[FormatItem<'static>] =
    format_description!("[year]-[month]-[day]T[hour]:[minute]:[second]Z");

pub fn format(t: OffsetDateTime) -> String {
    t.to_offset(UtcOffset::UTC)
        .format(FORMAT)
        .unwrap_or_default()
}

/// Human-readable form used in emails and the certificate.
pub fn human(t: OffsetDateTime) -> String {
    const HUMAN: &[FormatItem<'static>] =
        format_description!("[year]-[month]-[day] [hour]:[minute]:[second] UTC");
    t.to_offset(UtcOffset::UTC)
        .format(HUMAN)
        .unwrap_or_default()
}

/// `Dec 20, 2026`
pub fn short_date(t: OffsetDateTime) -> String {
    const SHORT: &[FormatItem<'static>] =
        format_description!("[month repr:short] [day padding:none], [year]");
    t.to_offset(UtcOffset::UTC)
        .format(SHORT)
        .unwrap_or_default()
}

pub fn serialize<S: Serializer>(t: &OffsetDateTime, s: S) -> Result<S::Ok, S::Error> {
    s.serialize_str(&format(*t))
}

pub mod option {
    use serde::Serializer;
    use time::OffsetDateTime;

    pub fn serialize<S: Serializer>(t: &Option<OffsetDateTime>, s: S) -> Result<S::Ok, S::Error> {
        match t {
            Some(t) => s.serialize_str(&super::format(*t)),
            None => s.serialize_none(),
        }
    }
}
