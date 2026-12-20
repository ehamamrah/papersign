//! PDF reading, stamping and the audit certificate.

pub mod certificate;
pub mod font;
pub mod geometry;
pub mod stamp;
pub mod writer;

use lopdf::Document;

pub const MAGIC: &[u8] = b"%PDF-";

/// Loads a PDF, removing permission-only encryption (empty user password) so
/// it can be modified and saved unencrypted.
pub fn load(bytes: &[u8]) -> anyhow::Result<Document> {
    let mut doc = Document::load_mem(bytes)?;
    if doc.trailer.has(b"Encrypt") || doc.encryption_state.is_some() {
        if doc.objects.is_empty() {
            anyhow::bail!("the PDF is password protected");
        }
        doc.trailer.remove(b"Encrypt");
        doc.encryption_state = None;
    }
    Ok(doc)
}

/// Validates an upload: PDF magic bytes near the start, parseable, at least one page.
/// Returns the page count.
pub fn inspect(bytes: &[u8]) -> Result<u32, &'static str> {
    let head = &bytes[..bytes.len().min(1024)];
    if !head.windows(MAGIC.len()).any(|w| w == MAGIC) {
        return Err("must be a PDF file");
    }
    let doc = load(bytes).map_err(|err| {
        tracing::info!(error = %err, "rejected upload: unreadable PDF");
        "could not be read as a PDF (it may be damaged or password protected)"
    })?;
    let pages = doc.get_pages();
    if pages.is_empty() {
        return Err("has no pages");
    }
    // Every page must resolve to a usable box, or stamping would fail later.
    for page_id in pages.values() {
        if geometry::PageGeometry::of(&doc, *page_id).is_err() {
            return Err("could not be read as a PDF (a page has no valid size)");
        }
    }
    Ok(pages.len() as u32)
}

/// Stamps every field value onto the original, appends the certificate and
/// returns the final PDF bytes.
pub fn build_signed(
    original: &[u8],
    fields: &[stamp::StampField<'_>],
    certificate: &certificate::CertificateData,
) -> anyhow::Result<Vec<u8>> {
    use anyhow::Context;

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
