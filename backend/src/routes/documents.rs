use std::collections::HashMap;

use axum::{
    extract::{Multipart, Path, Query, State, multipart::MultipartRejection},
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::json;
use sqlx::{Postgres, QueryBuilder};

use super::{created, data, no_content};
use crate::{
    auth::AuthUser,
    client::ClientInfo,
    crypto,
    error::{AppError, AppResult},
    input::{Errors, JsonObject, opt_bool, opt_string},
    jobs::Job,
    models::{
        AUDIT_COLUMNS, AuditEvent, AuditEventJson, DOCUMENT_COLUMNS, DOCUMENT_STATUSES, Document,
        DocumentSummaryJson, OwnerRef, RECIPIENT_COLUMNS, Recipient,
    },
    pdf,
    services::{
        audit::{self, Actor},
        documents, send,
    },
    state::AppState,
    storage::Storage,
};

pub const MAX_UPLOAD_BYTES: usize = 20 * 1024 * 1024;
const PER_PAGE_DEFAULT: i64 = 20;
const PER_PAGE_MAX: i64 = 100;

#[derive(Deserialize)]
pub struct ListQuery {
    status: Option<String>,
    q: Option<String>,
    scope: Option<String>,
    page: Option<String>,
    per_page: Option<String>,
}

fn like_pattern(q: &str) -> String {
    let escaped = q
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

/// `WHERE` clause of the document list. Built per request so each variant gets
/// its own plan: catch-all predicates such as `($1 OR owner_id = $2)` stop
/// PostgreSQL from using the owner/status/trigram indexes once it switches to a
/// generic plan for the prepared statement.
#[derive(Clone)]
struct ListFilter {
    owner_id: Option<i64>,
    status: Option<String>,
    /// Escaped `ILIKE` pattern.
    pattern: Option<String>,
}

impl ListFilter {
    fn push_where(&self, qb: &mut QueryBuilder<Postgres>) {
        qb.push(" WHERE TRUE");
        if let Some(owner_id) = self.owner_id {
            qb.push(" AND d.owner_id = ").push_bind(owner_id);
        }
        if let Some(status) = &self.status {
            qb.push(" AND d.status = ").push_bind(status.clone());
        }
        if let Some(pattern) = &self.pattern {
            // A UNION of two index-friendly lookups rather than `title ILIKE … OR
            // EXISTS (…)`, which forces a per-row subplan over every document.
            qb.push(" AND d.id IN (SELECT id FROM documents WHERE title ILIKE ")
                .push_bind(pattern.clone())
                .push(" UNION SELECT document_id FROM recipients WHERE name ILIKE ")
                .push_bind(pattern.clone())
                .push(" OR email ILIKE ")
                .push_bind(pattern.clone())
                .push(")");
        }
    }
}

/// `"a, b"` → `"d.a, d.b"`.
fn prefixed_columns(alias: &str, columns: &str) -> String {
    columns
        .split(',')
        .map(|c| format!("{alias}.{}", c.trim()))
        .collect::<Vec<_>>()
        .join(", ")
}

pub async fn index(
    State(state): State<AppState>,
    user: AuthUser,
    Query(query): Query<ListQuery>,
) -> AppResult<Response> {
    let mut errors = Errors::new();
    let scope = query
        .scope
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("mine");
    if scope != "mine" && scope != "all" {
        errors.add("scope", "must be mine or all");
    }
    let status = query
        .status
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    if status.is_some_and(|s| !DOCUMENT_STATUSES.contains(&s)) {
        errors.add("status", "is not a valid status");
    }
    errors.into_result()?;

    let page = query
        .page
        .as_deref()
        .and_then(|p| p.trim().parse::<i64>().ok())
        .unwrap_or(1)
        .max(1);
    let per_page = query
        .per_page
        .as_deref()
        .and_then(|p| p.trim().parse::<i64>().ok())
        .map(|p| p.clamp(1, PER_PAGE_MAX))
        .unwrap_or(PER_PAGE_DEFAULT);
    let q = query
        .q
        .as_deref()
        .map(str::trim)
        .filter(|q| !q.is_empty())
        .map(like_pattern);

    // Members only ever see their own documents, whatever scope they ask for.
    let see_all = user.is_admin() && scope == "all";
    let filter = ListFilter {
        owner_id: (!see_all).then_some(user.id),
        status: status.map(str::to_string),
        pattern: q,
    };

    // The three reads are independent: run them concurrently on the pool.
    let mut counts_query =
        QueryBuilder::<Postgres>::new("SELECT status, count(*) FROM documents d");
    ListFilter {
        status: None,
        pattern: None,
        ..filter.clone()
    }
    .push_where(&mut counts_query);
    counts_query.push(" GROUP BY status");

    let mut total_query = QueryBuilder::<Postgres>::new("SELECT count(*) FROM documents d");
    filter.push_where(&mut total_query);

    let mut page_query = QueryBuilder::<Postgres>::new(format!(
        "SELECT {} FROM documents d",
        prefixed_columns("d", DOCUMENT_COLUMNS)
    ));
    filter.push_where(&mut page_query);
    page_query
        .push(" ORDER BY d.created_at DESC, d.id DESC LIMIT ")
        .push_bind(per_page)
        .push(" OFFSET ")
        .push_bind((page - 1).saturating_mul(per_page));

    let (count_rows, total, docs) = tokio::try_join!(
        counts_query
            .build_query_as::<(String, i64)>()
            .fetch_all(&state.db),
        total_query.build_query_scalar::<i64>().fetch_one(&state.db),
        page_query.build_query_as::<Document>().fetch_all(&state.db),
    )?;
    let mut counts: HashMap<String, i64> = DOCUMENT_STATUSES
        .iter()
        .map(|s| (s.to_string(), 0))
        .collect();
    counts.extend(count_rows);

    // Owners and recipients of the page in two batched queries (no N+1), then
    // joined in memory through hash maps.
    let ids: Vec<i64> = docs.iter().map(|d| d.id).collect();
    let mut owner_ids: Vec<i64> = docs.iter().map(|d| d.owner_id).collect();
    owner_ids.sort_unstable();
    owner_ids.dedup();
    let (owners, recipients) = tokio::try_join!(
        sqlx::query_as::<_, OwnerRef>("SELECT id, name, email FROM users WHERE id = ANY($1)")
            .bind(&owner_ids)
            .fetch_all(&state.db),
        sqlx::query_as::<_, Recipient>(sql!(
            "SELECT {RECIPIENT_COLUMNS} FROM recipients WHERE document_id = ANY($1)
             ORDER BY signing_order, id"
        ))
        .bind(&ids)
        .fetch_all(&state.db),
    )?;
    let owners: HashMap<i64, OwnerRef> = owners.into_iter().map(|o| (o.id, o)).collect();
    let mut recipients_by_doc: HashMap<i64, Vec<Recipient>> = HashMap::new();
    for r in recipients {
        recipients_by_doc.entry(r.document_id).or_default().push(r);
    }

    let items: Vec<DocumentSummaryJson> = docs
        .iter()
        .map(|d| {
            let owner = owners.get(&d.owner_id).cloned().unwrap_or(OwnerRef {
                id: d.owner_id,
                name: String::new(),
                email: String::new(),
            });
            let rs = recipients_by_doc
                .get(&d.id)
                .map(Vec::as_slice)
                .unwrap_or_default();
            DocumentSummaryJson::new(d, owner, rs, &state.config)
        })
        .collect();

    let counts_json: serde_json::Map<String, serde_json::Value> = DOCUMENT_STATUSES
        .iter()
        .map(|s| (s.to_string(), json!(counts.get(*s).copied().unwrap_or(0))))
        .collect();
    Ok(axum::Json(json!({
        "data": items,
        "meta": { "page": page, "per_page": per_page, "total": total, "counts": counts_json },
    }))
    .into_response())
}

/// Keeps only the base name, without control characters, ending in `.pdf`.
fn sanitize_file_name(raw: Option<&str>) -> String {
    let base = raw
        .unwrap_or_default()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default();
    let cleaned: String = base
        .chars()
        .filter(|c| !c.is_control() && !matches!(c, '"' | '<' | '>' | '|' | '?' | '*' | ':'))
        .take(200)
        .collect();
    let cleaned = cleaned.trim().trim_start_matches('.').to_string();
    let name = if cleaned.is_empty() {
        "document.pdf".to_string()
    } else {
        cleaned
    };
    if name.to_lowercase().ends_with(".pdf") {
        name
    } else {
        format!("{name}.pdf")
    }
}

fn file_too_large() -> AppError {
    AppError::invalid("file", "must be at most 20 MB")
}

pub async fn create(
    State(state): State<AppState>,
    user: AuthUser,
    client: ClientInfo,
    multipart: Result<Multipart, MultipartRejection>,
) -> AppResult<Response> {
    // Each upload is parsed and stored (up to 20 MB): bound how fast one account can do it.
    state.limiter.check(
        format!("upload:{}", user.id),
        60,
        std::time::Duration::from_secs(3600),
    )?;
    let mut multipart = multipart
        .map_err(|_| AppError::invalid("file", "must be uploaded as multipart/form-data"))?;

    // `Bytes` is kept as is: copying it into a Vec would double peak memory per upload.
    let mut file: Option<(Option<String>, bytes::Bytes)> = None;
    let mut title: Option<String> = None;
    loop {
        let field = match multipart.next_field().await {
            Ok(Some(field)) => field,
            Ok(None) => break,
            Err(err) if err.status().as_u16() == 413 => return Err(file_too_large()),
            Err(_) => return Err(AppError::invalid("file", "could not be read")),
        };
        match field.name() {
            Some("file") => {
                let name = field.file_name().map(str::to_string);
                let bytes = field.bytes().await.map_err(|err| {
                    if err.status().as_u16() == 413 {
                        file_too_large()
                    } else {
                        AppError::invalid("file", "could not be read")
                    }
                })?;
                file = Some((name, bytes));
            }
            Some("title") => {
                title = Some(
                    field
                        .text()
                        .await
                        .map_err(|_| AppError::invalid("title", "could not be read"))?,
                );
            }
            _ => {}
        }
    }

    let Some((file_name, bytes)) = file else {
        return Err(AppError::invalid("file", "is required"));
    };
    if bytes.is_empty() {
        return Err(AppError::invalid("file", "must not be empty"));
    }
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(file_too_large());
    }
    let file_name = sanitize_file_name(file_name.as_deref());
    let title = match title
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
    {
        Some(t) if t.chars().count() > 200 => {
            return Err(AppError::invalid(
                "title",
                "is too long (maximum is 200 characters)",
            ));
        }
        Some(t) => t,
        None => {
            let stem = file_name
                .rsplit_once('.')
                .map(|(stem, _)| stem)
                .unwrap_or(&file_name)
                .trim();
            if stem.is_empty() {
                "Untitled document".to_string()
            } else {
                stem.chars().take(200).collect()
            }
        }
    };

    let (bytes, page_count) = tokio::task::spawn_blocking(move || {
        let result = pdf::inspect(&bytes);
        (bytes, result)
    })
    .await
    .map_err(anyhow::Error::from)?;
    let page_count = page_count.map_err(|m| AppError::invalid("file", m))?;
    let sha256 = crypto::sha256_hex(&bytes);

    let id: i64 = sqlx::query_scalar("SELECT nextval('documents_id_seq')")
        .fetch_one(&state.db)
        .await?;
    let key = Storage::original_key(id);
    state.storage.write(&key, &bytes).await?;

    let result: AppResult<()> = async {
        let mut tx = state.db.begin().await?;
        sqlx::query(
            "INSERT INTO documents (id, owner_id, title, page_count, file_name, file_size,
                 original_path, original_sha256)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(id)
        .bind(user.id)
        .bind(&title)
        .bind(page_count as i32)
        .bind(&file_name)
        .bind(bytes.len() as i64)
        .bind(&key)
        .bind(&sha256)
        .execute(&mut *tx)
        .await?;
        audit::log(
            &mut tx,
            audit::Event {
                document_id: id,
                action: "document_created",
                actor: &Actor::user(&user),
                recipient_id: None,
                client: Some(&client),
                metadata: json!({ "file_name": file_name, "page_count": page_count, "sha256": sha256 }),
            },
        )
        .await?;
        tx.commit().await?;
        Ok(())
    }
    .await;
    if let Err(err) = result {
        state.storage.delete_document(id).await;
        return Err(err);
    }

    let mut conn = state.db.acquire().await?;
    Ok(created(
        documents::document_json(&mut conn, &state.config, id).await?,
    ))
}

pub async fn show(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = documents::find_visible(&state.db, &user, id).await?;
    let mut conn = state.db.acquire().await?;
    Ok(data(
        documents::document_json(&mut conn, &state.config, doc.id).await?,
    ))
}

pub async fn update(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    if doc.status != "draft" {
        return Err(AppError::invalid_state(
            "Only draft documents can be edited",
        ));
    }

    let mut errors = Errors::new();
    let title = match opt_string(&body, "title", "title", &mut errors) {
        None => None,
        Some(t) => {
            let t = t.unwrap_or_default().trim().to_string();
            if t.is_empty() {
                errors.add("title", "can't be blank");
            } else if t.chars().count() > 200 {
                errors.add("title", "is too long (maximum is 200 characters)");
            }
            Some(t)
        }
    };
    let message = opt_string(&body, "message", "message", &mut errors).map(|m| {
        let m = m.map(|m| m.trim().to_string()).filter(|m| !m.is_empty());
        if m.as_ref().is_some_and(|m| m.chars().count() > 2000) {
            errors.add("message", "is too long (maximum is 2000 characters)");
        }
        m
    });
    let sequential = opt_bool(
        &body,
        "sequential_signing",
        "sequential_signing",
        &mut errors,
    );
    errors.into_result()?;

    sqlx::query(
        "UPDATE documents SET title = COALESCE($2, title),
             message = CASE WHEN $3 THEN $4 ELSE message END,
             sequential_signing = COALESCE($5, sequential_signing),
             updated_at = now()
         WHERE id = $1",
    )
    .bind(doc.id)
    .bind(title)
    .bind(message.is_some())
    .bind(message.flatten())
    .bind(sequential)
    .execute(&mut *tx)
    .await?;
    let json = documents::document_json(&mut tx, &state.config, doc.id).await?;
    tx.commit().await?;
    Ok(data(json))
}

pub async fn destroy(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    if !matches!(doc.status.as_str(), "draft" | "voided" | "declined") {
        return Err(AppError::invalid_state(
            "Only draft, declined or voided documents can be deleted",
        ));
    }
    sqlx::query("DELETE FROM documents WHERE id = $1")
        .bind(doc.id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    state.storage.delete_document(doc.id).await;
    tracing::info!(document_id = doc.id, "document deleted");
    Ok(no_content())
}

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
    storage: &Storage,
    key: &str,
    disposition: HeaderValue,
) -> AppResult<Response> {
    use tokio::io::AsyncReadExt;

    let (file, len) = storage.open(key).await?;
    let chunks = futures_util::stream::unfold(Some(file), |file| async move {
        let mut file = file?;
        let mut buf = vec![0u8; 64 * 1024];
        match file.read(&mut buf).await {
            Ok(0) => None,
            Ok(n) => {
                buf.truncate(n);
                Some((Ok(bytes::Bytes::from(buf)), Some(file)))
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

pub async fn file(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = documents::find_visible(&state.db, &user, id).await?;
    pdf_response(
        &state.storage,
        &doc.original_path,
        content_disposition("inline", &doc.file_name),
    )
    .await
}

pub async fn signed_file(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = documents::find_visible(&state.db, &user, id).await?;
    let Some(path) = doc.signed_path.as_deref().filter(|_| doc.has_signed_file()) else {
        return Err(AppError::NotFound(
            "The signed PDF is not available yet".into(),
        ));
    };
    pdf_response(
        &state.storage,
        path,
        content_disposition("attachment", &doc.signed_file_name()),
    )
    .await
}

pub async fn audit_events(
    State(state): State<AppState>,
    user: AuthUser,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let doc = documents::find_visible(&state.db, &user, id).await?;
    let events = sqlx::query_as::<_, AuditEvent>(sql!(
        "SELECT {AUDIT_COLUMNS} FROM audit_events WHERE document_id = $1 ORDER BY created_at, id"
    ))
    .bind(doc.id)
    .fetch_all(&state.db)
    .await?;
    Ok(data(
        events.iter().map(AuditEventJson::from).collect::<Vec<_>>(),
    ))
}

/// draft → sent: checks the document is ready and emails the first recipients.
pub async fn send(
    State(state): State<AppState>,
    user: AuthUser,
    client: ClientInfo,
    Path(id): Path<i64>,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    if doc.status != "draft" {
        return Err(AppError::invalid_state("Only draft documents can be sent"));
    }

    let recipients = documents::recipients(&mut tx, doc.id).await?;
    let fields = documents::fields(&mut tx, doc.id).await?;
    let mut problems = Errors::new();
    if recipients.is_empty() {
        problems.add("recipients", "add at least one recipient");
    }
    for r in &recipients {
        if !fields.iter().any(|f| f.recipient_id == r.id) {
            problems.add(
                "fields",
                format!("{} ({}) has no fields to fill in", r.name, r.email),
            );
        }
    }
    let orphans = fields
        .iter()
        .filter(|f| !recipients.iter().any(|r| r.id == f.recipient_id))
        .count();
    if orphans > 0 {
        problems.add(
            "fields",
            format!("{orphans} field(s) are not assigned to a recipient"),
        );
    }
    let out_of_range = fields.iter().filter(|f| f.page > doc.page_count).count();
    if out_of_range > 0 {
        problems.add(
            "fields",
            format!("{out_of_range} field(s) are on pages that don't exist"),
        );
    }
    if !problems.is_empty() {
        return Err(AppError::NotReady {
            message: "The document is not ready to be sent".into(),
            details: problems.0,
        });
    }

    let doc = sqlx::query_as::<_, Document>(sql!(
        "UPDATE documents SET status = 'sent', sent_at = now(), updated_at = now()
         WHERE id = $1 RETURNING {DOCUMENT_COLUMNS}"
    ))
    .bind(doc.id)
    .fetch_one(&mut *tx)
    .await?;
    audit::log(
        &mut tx,
        audit::Event {
            document_id: doc.id,
            action: "document_sent",
            actor: &Actor::user(&user),
            recipient_id: None,
            client: Some(&client),
            metadata: json!({
                "recipient_count": recipients.len(),
                "sequential_signing": doc.sequential_signing,
            }),
        },
    )
    .await?;
    send::notify_next_group(&mut tx, &state.jobs, &doc).await?;
    let json = documents::document_json(&mut tx, &state.config, doc.id).await?;
    tx.commit().await?;
    state.jobs.wake();
    Ok(data(json))
}

/// sent → voided: signing links stop working and notified recipients are told.
pub async fn void(
    State(state): State<AppState>,
    user: AuthUser,
    client: ClientInfo,
    Path(id): Path<i64>,
    JsonObject(body): JsonObject,
) -> AppResult<Response> {
    let mut tx = state.db.begin().await?;
    let doc = documents::lock_visible(&mut tx, &user, id).await?;
    if doc.status != "sent" {
        return Err(AppError::invalid_state(
            "Only documents out for signature can be voided",
        ));
    }
    let mut errors = Errors::new();
    let reason = opt_string(&body, "reason", "reason", &mut errors)
        .flatten()
        .map(|r| r.trim().to_string())
        .filter(|r| !r.is_empty());
    if reason.as_ref().is_some_and(|r| r.chars().count() > 500) {
        errors.add("reason", "is too long (maximum is 500 characters)");
    }
    errors.into_result()?;

    sqlx::query(
        "UPDATE documents SET status = 'voided', voided_at = now(), void_reason = $2,
             updated_at = now() WHERE id = $1",
    )
    .bind(doc.id)
    .bind(&reason)
    .execute(&mut *tx)
    .await?;
    let mut metadata = json!({});
    if let Some(r) = &reason {
        metadata["reason"] = json!(r);
    }
    audit::log(
        &mut tx,
        audit::Event {
            document_id: doc.id,
            action: "document_voided",
            actor: &Actor::user(&user),
            recipient_id: None,
            client: Some(&client),
            metadata,
        },
    )
    .await?;

    // Everyone who already received a link learns that it no longer works.
    let owner = documents::user(&mut tx, doc.owner_id).await?;
    let cancellations: Vec<Job> = documents::recipients(&mut tx, doc.id)
        .await?
        .into_iter()
        .filter(|r| !r.is_pending())
        .map(|r| Job::SigningCancelled {
            recipient_name: r.name,
            recipient_email: r.email,
            title: doc.title.clone(),
            sender_name: owner.name.clone(),
            sender_email: owner.email.clone(),
            reason: reason.clone(),
        })
        .collect();
    state.jobs.enqueue_many(&mut tx, &cancellations).await?;
    let json = documents::document_json(&mut tx, &state.config, doc.id).await?;
    tx.commit().await?;
    state.jobs.wake();
    Ok(data(json))
}
