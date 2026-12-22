//! PNG images as `data:image/png;base64,…` URLs, the form signatures travel in.

use base64::{
    Engine, alphabet,
    engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig, general_purpose::STANDARD},
};

const PREFIX: &str = "data:image/png;base64,";

const BASE64: GeneralPurpose = GeneralPurpose::new(
    &alphabet::STANDARD,
    GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent),
);

/// Decodes a PNG data URL into bytes (no image validation).
pub fn decode(value: &str) -> Option<Vec<u8>> {
    let value = value.trim();
    let prefix = value.get(..PREFIX.len())?;
    if !prefix.eq_ignore_ascii_case(PREFIX) {
        return None;
    }
    let data: String = value[PREFIX.len()..]
        .chars()
        .filter(|c| !c.is_ascii_whitespace())
        .collect();
    BASE64.decode(data).ok()
}

pub fn encode(png: &[u8]) -> String {
    format!("{PREFIX}{}", STANDARD.encode(png))
}
