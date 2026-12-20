# PaperSign backend

The PaperSign HTTP API in Rust (Axum + PostgreSQL). It implements
[`../contracts/openapi.yaml`](../contracts/openapi.yaml) and also handles email delivery, file
storage, background jobs and generating the final signed PDF with its audit certificate.

## Running locally

You need Rust 1.100+ and Docker.

```bash
# PostgreSQL and a mail catcher (web UI at http://localhost:8025)
docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine
docker run -d --name papersign-dev-mail -p 1025:1025 -p 8025:8025 axllent/mailpit

export DATABASE_URL=postgres://postgres:postgres@localhost:5433/postgres
export SECRET_KEY=$(openssl rand -hex 64)   # keep it stable, or signing links stop working
export APP_URL=http://localhost:3000
export STORAGE_DIR=./data
export SMTP_HOST=localhost SMTP_PORT=1025
cargo run
```

The server listens on `:8000`. Migrations run automatically on boot. In debug builds CORS
allows `http://localhost:3000`, so the Next.js dev server can call the API directly. It
normally proxies `/api` instead.

Before committing, run `cargo fmt` and `cargo clippy -- -D warnings`.

## Docker

```bash
docker build -t papersign-backend .
```

This is a multi-stage build: dependencies are cached in their own layer, the binary is
stripped, and the runtime is `debian:bookworm-slim` running as a non-root user (uid 10001).
The image listens on port 8000, stores files in the `/data` volume, logs JSON to stdout, and
has a `HEALTHCHECK` that runs `papersign-backend healthcheck`, which calls `GET /health`.
See `../docker-compose.yml` for the full stack (db, backend, frontend, nginx proxy).

## Configuration

| Variable | Default | Notes |
|---|---|---|
| `DATABASE_URL` | required | `postgres://user:pass@host:5432/db` |
| `SECRET_KEY` | required | ≥ 64 hex chars. HMAC key for signing links. Changing it invalidates links that were already sent |
| `APP_URL` | required | Public URL, used to build `{APP_URL}/sign/{token}` links |
| `BIND_ADDR` | `0.0.0.0:8000` | |
| `STORAGE_DIR` | `/data` | Original and signed PDFs |
| `MAIL_FROM` | `PaperSign <no-reply@localhost>` | Signing emails are sent as `"<Sender> via PaperSign" <address>`, with Reply-To set to the sender |
| `SMTP_HOST` | unset | When unset, emails are logged and dropped |
| `SMTP_PORT` | 25 / 587 / 465 | Default depends on `SMTP_SECURITY` |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | unset | |
| `SMTP_SECURITY` | `none` | `none`, `starttls` or `tls` |
| `RUST_LOG` | `info` | `tracing` filter, e.g. `info,sqlx=warn` |
| `RUST_LOG_FORMAT` | `json` in release builds | `json` or `text` |
| `DATABASE_MAX_CONNECTIONS` | `20` | PostgreSQL pool size (2–500). Must be greater than `JOB_CONCURRENCY` |
| `JOB_CONCURRENCY` | `4` | Background jobs (emails, PDF builds) run at the same time (1–64) |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` in debug builds, none in release | Comma-separated |

## Architecture

```
src/
  main.rs            boot: config, tracing, DB + migrations, job worker, graceful shutdown
  app.rs             router, request ids, request logging (signing tokens redacted), CORS, /health
  config.rs          environment variables
  error.rs           AppError → {"error":{code,message,details}} with the contract's status codes
  input.rs           JSON body extractor + per-attribute validation helpers
  auth.rs            bearer sessions (sha256 digests stored), AuthUser / AdminUser extractors
  crypto.rs          random tokens, HMAC signing tokens, Argon2id passwords
  client.rs          client IP (forwarding headers trusted only from private/loopback peers) + user agent
  ratelimit.rs       in-memory fixed-window limiter (login, setup, /api/sign/*, reminders, uploads)
  models.rs          rows and their contract JSON shapes
  routes/            setup, auth, users, documents, recipients, fields, signing
  services/          audit log, document loading/visibility, send, signing rules, finalize
  jobs.rs            Postgres-backed job queue and worker
  mail/              lettre SMTP transport, minijinja HTML + text templates
  pdf/               geometry, stamping, certificate, embedded fonts, content-stream writer
  storage.rs         atomic file writes under STORAGE_DIR
migrations/          SQL, embedded with sqlx::migrate!
fonts/               DejaVu Sans (Bitstream Vera license), embedded into the binary
```

**Data and security.**
- Every document query is scoped: members see only their own documents, admins see all.
  A document you can't see returns 404.
- Session tokens and signing tokens are 32 bytes of randomness or HMAC output. Only their
  SHA-256 digests are stored. Signing tokens are looked up by digest and compared in
  constant time.
- A signing token is `base64url(HMAC-SHA256(SECRET_KEY, "recipient:{id}:" ++ salt))`, so the
  owner's `signing_url` can be recomputed whenever it is needed.
- Uploads are checked for PDF magic bytes, parsed, required to have pages, and limited to 20 MB.
- Signature images must be decodable PNGs of at most 2 MB and 5000×5000 px.
- Rate limits (per backend instance, in memory): login 10 per 3 min per IP and 20 per hour per
  email; setup 10 per min per IP; signing pages 120 per min per IP (15 writes); reminders 3 per
  hour per recipient; uploads 60 per hour per user.
- Team changes that could remove an administrator lock all admin rows first, so two admins
  demoting or deleting each other at the same moment can't leave the instance without one.
- Every response defaults to `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- `X-Real-IP` / `X-Forwarded-For` are only trusted when the TCP peer is a private or loopback
  address (the proxy). Clients that reach the backend directly are identified by their socket
  address, so they can't spoof an IP to dodge rate limits or forge the audit trail.
- Argon2 runs on the blocking pool with at most one hash per CPU core at a time, so a burst of
  logins can't exhaust memory.

**Performance.**
- No N+1 queries: list pages load owners and recipients with one `= ANY($1)` query each, and
  multi-row writes (`PUT /fields`, signing values, recipient notifications, job batches) use a
  single `UNNEST` statement.
- `GET /documents` builds its `WHERE` clause per request instead of using catch-all predicates
  like `($1 OR owner_id = $2)`, so the owner, status and trigram indexes stay usable. Its count,
  total and page queries run concurrently.
- Search (`q`) uses `pg_trgm` GIN indexes on document titles and recipient names and emails.
- PDFs are streamed from disk in 64 KiB chunks. The nginx proxy doesn't buffer them.

**Jobs.** Emails and signed-PDF generation are rows in the `jobs` table. Each job is inserted
in the same transaction as the state change that causes it, so nothing is lost on a crash.
The worker claims jobs with `FOR UPDATE SKIP LOCKED` and runs up to `JOB_CONCURRENCY` at once,
so a slow SMTP server or a large PDF doesn't hold up other emails. Failures are retried with
exponential backoff: 8 attempts for emails, 5 for finalization. A lock older than 15 minutes
counts as stale and the job is picked up again. On shutdown the worker stops claiming and
lets running jobs finish. An hourly maintenance task deletes expired sessions, jobs finished
more than 14 days ago and jobs that failed more than 90 days ago.

**Signing.** `POST /sign/:token/complete` validates the submission first, then locks the
document row (`SELECT … FOR UPDATE`) while it records the values. This serializes signers
who finish at the same moment, so exactly one of them completes the document and queues
`finalize_document`. With sequential signing, the next `signing_order` group is notified
inside the same transaction.

**Signed PDF.** `finalize_document` does the following:
1. Loads the original with `lopdf` and checks its SHA-256.
2. Stamps each field in display space: the CropBox clipped to the MediaBox, with `/Rotate`
   applied, as pdf.js shows it (CR-001). One `cm` maps display space to user space, and the
   original content is wrapped in `q … Q`.
   - Signatures and initials become RGB image XObjects, using an SMask for transparency,
     fitted to the box with the aspect ratio kept and centered.
   - Text uses an embedded subset of DejaVu Sans (Type0/Identity-H with ToUnicode, so any
     Latin, Greek or Cyrillic name renders and can be searched). It shrinks to fit and wraps
     for `text` fields.
   - Checkboxes get a vector tick.
3. Appends A4 certificate pages: a summary with the original SHA-256, each signer's
   timestamps, IP and user agent, and the full audit trail.
4. Stores the file and its SHA-256 (`signed_file_sha256`), logs `signed_file_generated`,
   and emails the owner and every signer. The PDF is attached when it is under 10 MB.

**Audit.** Every state change writes an `audit_events` row with the IP and user agent. The
actor's name and email are copied onto the row, so the trail survives user deletion.
`email_sent` is recorded when the SMTP server accepts a signing request.
