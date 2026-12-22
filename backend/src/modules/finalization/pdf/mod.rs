//! Builds the final PDF: field stamping and the audit certificate.

pub mod certificate;
pub mod font;
pub mod stamp;
pub mod writer;

use anyhow::Context;

use crate::platform::pdf::load;

/// Stamps every field value onto the original, appends the certificate and
/// returns the final PDF bytes.
pub fn build_signed(
    original: &[u8],
    fields: &[stamp::StampField<'_>],
    certificate: &certificate::CertificateData,
) -> anyhow::Result<Vec<u8>> {
    let mut doc = load(original).context("cannot read the original PDF")?;
    let mut fonts = font::FontSet::new(&mut doc);
    stamp::stamp_all(&mut doc, &mut fonts, fields).context("stamping failed")?;
    certificate::append(&mut doc, &mut fonts, certificate).context("certificate failed")?;
    fonts.write(&mut doc)?;

    // Document info: keep what was there, set title and producer.
    let mut info = doc
        .trailer
        .get(b"Info")
        .ok()
        .and_then(|o| doc.dereference(o).ok())
        .and_then(|(_, o)| o.as_dict().ok().cloned())
        .unwrap_or_default();
    info.set("Title", text_string(&certificate.title));
    info.set("Producer", lopdf::Object::string_literal("PaperSign"));
    let info_id = doc.add_object(info);
    doc.trailer.set("Info", info_id);

    let mut out = Vec::new();
    doc.save_to(&mut out)
        .context("cannot write the signed PDF")?;
    Ok(out)
}

/// A PDF text string: PDFDocEncoding-compatible ASCII as is, otherwise UTF-16BE with a BOM.
fn text_string(text: &str) -> lopdf::Object {
    if text.is_ascii() {
        lopdf::Object::string_literal(text)
    } else {
        let mut bytes = vec![0xFE, 0xFF];
        for unit in text.encode_utf16() {
            bytes.extend_from_slice(&unit.to_be_bytes());
        }
        lopdf::Object::String(bytes, lopdf::StringFormat::Hexadecimal)
    }
}
