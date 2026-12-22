use std::{sync::Arc, time::Duration};

use axum::{
    extract::{Multipart, State, multipart::MultipartRejection},
    response::Response,
};

use crate::modules::accounts::AuthUser;
use crate::modules::documents::service::{Library, Upload};
use crate::platform::{
    error::{AppError, AppResult},
    http::{client::ClientInfo, created},
    ratelimit::RateLimiter,
};

pub async fn create(
    State(library): State<Library>,
    State(limiter): State<Arc<RateLimiter>>,
    user: AuthUser,
    client: ClientInfo,
    multipart: Result<Multipart, MultipartRejection>,
) -> AppResult<Response> {
    // Each upload is parsed and stored (up to 20 MB): bound how fast one account can do it.
    limiter.check(format!("upload:{}", user.id), 60, Duration::from_secs(3600))?;
    let multipart = multipart
        .map_err(|_| AppError::invalid("file", "must be uploaded as multipart/form-data"))?;
    let upload = read_form(multipart).await?;
    Ok(created(library.upload(&user, &client, upload).await?))
}

async fn read_form(mut multipart: Multipart) -> AppResult<Upload> {
    let mut upload = Upload::default();
    loop {
        let field = match multipart.next_field().await {
            Ok(Some(field)) => field,
            Ok(None) => return Ok(upload),
            Err(err) if err.status().as_u16() == 413 => return Err(Upload::too_large()),
            Err(_) => return Err(AppError::invalid("file", "could not be read")),
        };
        match field.name() {
            Some("file") => {
                upload.file_name = field.file_name().map(str::to_string);
                let bytes = field.bytes().await.map_err(|err| {
                    if err.status().as_u16() == 413 {
                        Upload::too_large()
                    } else {
                        AppError::invalid("file", "could not be read")
                    }
                })?;
                upload.file = Some(bytes);
            }
            Some("title") => {
                let title = field
                    .text()
                    .await
                    .map_err(|_| AppError::invalid("title", "could not be read"))?;
                upload.title = Some(title);
            }
            _ => {}
        }
    }
}
