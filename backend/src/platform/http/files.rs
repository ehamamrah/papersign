//! Streaming stored PDFs to the client.

use axum::{
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};

use crate::platform::{
    error::AppResult,
    storage::{FileStorage, StoredFile},
};

/// `inline; filename="..."; filename*=UTF-8''...`
pub fn content_disposition(kind: &str, file_name: &str) -> HeaderValue {
    let ascii: String = file_name
        .chars()
        .map(|c| {
            if c.is_ascii_graphic() || c == ' ' {
                c
            } else {
                '_'
            }
        })
        .filter(|c| *c != '"' && *c != '\\')
        .collect();
    let mut encoded = String::new();
    for b in file_name.bytes() {
        if b.is_ascii_alphanumeric() || b"-._~".contains(&b) {
            encoded.push(b as char);
        } else {
            encoded.push_str(&format!("%{b:02X}"));
        }
    }
    HeaderValue::from_str(&format!(
        "{kind}; filename=\"{ascii}\"; filename*=UTF-8''{encoded}"
    ))
    .unwrap_or_else(|_| HeaderValue::from_static("attachment"))
}

/// Streams a stored PDF in 64 KiB chunks instead of loading the whole file
/// (up to 20 MB) into memory for every download.
pub async fn pdf_response(
    storage: &dyn FileStorage,
    key: &str,
    disposition: HeaderValue,
) -> AppResult<Response> {
    use tokio::io::AsyncReadExt;

    let StoredFile { reader, len } = storage.open(key).await?;
    let chunks = futures_util::stream::unfold(Some(reader), |reader| async move {
        let mut reader = reader?;
        let mut buf = vec![0u8; 64 * 1024];
        match reader.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                Some((Ok(bytes::Bytes::from(buf)), Some(reader)))
            }
            // Yield the error once, then end the stream.
            Err(err) => Some((Err::<bytes::Bytes, _>(err), None)),
        }
    });
    Ok((
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/pdf"),
            ),
            (header::CONTENT_LENGTH, HeaderValue::from(len)),
            (header::CONTENT_DISPOSITION, disposition),
            (
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, no-store"),
            ),
            (
                header::X_CONTENT_TYPE_OPTIONS,
                HeaderValue::from_static("nosniff"),
            ),
            (
                header::REFERRER_POLICY,
                HeaderValue::from_static("no-referrer"),
            ),
        ],
        axum::body::Body::from_stream(chunks),
    )
        .into_response())
}
