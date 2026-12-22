//! Reading PDFs: loading, checking an upload and page geometry.

pub mod geometry;

use lopdf::Document;

const MAGIC: &[u8] = b"%PDF-";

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
