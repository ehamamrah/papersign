//! The status machines of documents and recipients. Every rule about which change
//! is allowed when lives here.
//!
//! ```text
//! Document:   draft → sent → completed | declined | voided
//! Recipient:  pending → sent → viewed → signed | declined   (viewing is optional)
//! ```

use std::fmt;

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentStatus {
    Draft,
    Sent,
    Completed,
    Declined,
    Voided,
}

impl DocumentStatus {
    pub const ALL: [Self; 5] = [
        Self::Draft,
        Self::Sent,
        Self::Completed,
        Self::Declined,
        Self::Voided,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Draft => "draft",
            Self::Sent => "sent",
            Self::Completed => "completed",
            Self::Declined => "declined",
            Self::Voided => "voided",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|s| s.as_str() == value)
    }

    pub fn can_become(self, next: Self) -> bool {
        matches!(
            (self, next),
            (Self::Draft, Self::Sent)
                | (Self::Sent, Self::Completed | Self::Declined | Self::Voided)
        )
    }

    /// Title, recipients and fields are frozen once the document is sent.
    pub fn is_editable(self) -> bool {
        self == Self::Draft
    }

    /// Documents that are out for signature or completed must be kept.
    pub fn is_deletable(self) -> bool {
        matches!(self, Self::Draft | Self::Declined | Self::Voided)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum RecipientStatus {
    Pending,
    Sent,
    Viewed,
    Signed,
    Declined,
}

impl RecipientStatus {
    pub const ALL: [Self; 5] = [
        Self::Pending,
        Self::Sent,
        Self::Viewed,
        Self::Signed,
        Self::Declined,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Sent => "sent",
            Self::Viewed => "viewed",
            Self::Signed => "signed",
            Self::Declined => "declined",
        }
    }

    pub fn can_become(self, next: Self) -> bool {
        matches!(
            (self, next),
            (Self::Pending, Self::Sent)
                | (Self::Sent, Self::Viewed)
                | (Self::Sent | Self::Viewed, Self::Signed | Self::Declined)
        )
    }

    /// Has a live link and can still sign.
    pub fn awaits_signature(self) -> bool {
        self.can_become(Self::Signed)
    }
}

/// Why a recipient can't sign right now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SigningBlock {
    Voided,
    DocumentCompleted,
    AlreadySigned,
    Declined,
    NotYourTurn,
}

/// `None` when the recipient may sign.
pub fn signing_block(document: DocumentStatus, recipient: RecipientStatus) -> Option<SigningBlock> {
    match (document, recipient) {
        (DocumentStatus::Voided, _) => Some(SigningBlock::Voided),
        (DocumentStatus::Completed, _) => Some(SigningBlock::DocumentCompleted),
        (_, RecipientStatus::Signed) => Some(SigningBlock::AlreadySigned),
        (DocumentStatus::Declined, _) | (_, RecipientStatus::Declined) => {
            Some(SigningBlock::Declined)
        }
        (_, RecipientStatus::Pending) => Some(SigningBlock::NotYourTurn),
        (_, RecipientStatus::Sent | RecipientStatus::Viewed) => None,
    }
}

/// A status read from the database that this version doesn't know.
#[derive(Debug, thiserror::Error)]
#[error("unknown {kind} status {value:?}")]
pub struct UnknownStatus {
    kind: &'static str,
    value: String,
}

impl TryFrom<String> for DocumentStatus {
    type Error = UnknownStatus;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value).ok_or(UnknownStatus {
            kind: "document",
            value,
        })
    }
}

impl TryFrom<String> for RecipientStatus {
    type Error = UnknownStatus;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::ALL
            .into_iter()
            .find(|s| s.as_str() == value)
            .ok_or(UnknownStatus {
                kind: "recipient",
                value,
            })
    }
}

impl fmt::Display for DocumentStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
