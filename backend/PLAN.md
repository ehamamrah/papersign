# Backend Plan (Rust)

## Architecture

```
browser ──▶ proxy (nginx :80) ──┬── /api/*  ──▶ backend  (Rust/Axum :8000)
                                └── /*      ──▶ frontend (Next.js :3000)

backend
  ├ app: composition root, axum router (/api/..., /health)
  ├ modules: accounts, audit, documents, signing, finalization, notifications
  ├ platform: jobs worker (tokio task, polls `jobs` table), storage, mail, http, pdf reading
  ├─▶ PostgreSQL (sqlx, embedded migrations)
  └─▶ STORAGE_DIR (/data volume): originals, signed PDFs
```

## Data model (SQL migrations)

```
users          id bigserial, name, email citext/lower unique, password_hash, role text check (admin|member), created_at, updated_at
sessions       id, user_id fk cascade, token_digest bytea unique, expires_at, last_used_at, ip, user_agent, created_at
documents      id, owner_id fk, title, message, status check (draft|sent|completed|declined|voided),
               sequential_signing bool, page_count int, file_name, file_size bigint, original_path,
               original_sha256, signed_path, signed_file_sha256, sent_at, completed_at, voided_at, void_reason,
               created_at, updated_at
recipients     id, document_id fk cascade, name, email, signing_order int ≥ 1,
               status check (pending|sent|viewed|signed|declined), token_salt bytea, token_digest bytea unique,
               sent_at, viewed_at, signed_at, declined_at, decline_reason, signed_ip, signed_user_agent, created_at, updated_at
fields         id, document_id fk cascade, recipient_id fk cascade, field_type check (...), page int,
               x, y, width, height double precision (checks 0..1, x+width ≤ 1, y+height ≤ 1),
               required bool, label, value text, created_at, updated_at
audit_events   id, document_id fk cascade, recipient_id null, user_id null, actor_name, actor_email,
               action text, ip, user_agent, metadata jsonb, created_at
jobs           id, kind text, payload jsonb, run_at, attempts int, last_error, locked_at, done_at, created_at
```

**Signing token**: `token = base64url(HMAC-SHA256(SECRET_KEY, "recipient:{id}:" ++ token_salt))`.
Store `token_digest = sha256(token)`. The owner's `signing_url` is recomputed from the salt.
Lookup: `sha256(presented)` → recipients by digest.

**Session token**: 32 random bytes base64url, store sha256 digest, 30-day expiry, touch `last_used_at`.

## Key flows
1. **Upload** `POST /api/documents` (multipart, axum `DefaultBodyLimit` 21 MB): check `%PDF-`, parse
   with lopdf, page count, write file, sha256, insert, audit `document_created`.
2. **Edit**: recipients CRUD; `PUT /fields` = transactional upsert/delete, validation errors keyed
   `fields[<index>].<attr>` (CR-002).
3. **Send**: readiness checks → `not_ready` details; mark first eligible group `sent`; enqueue
   `send_email(signing_request)` jobs; audit `document_sent`, `email_sent` (on job success).
4. **Sign**: `GET /sign/:token` marks viewed once. `POST /complete`: tx + `FOR UPDATE` on document,
   validate per type (keys `fields.<id>`, `consent`), store values (signatures as PNG data URL in
   `value` is fine), recipient → signed, sequential progression, last signer → document completed +
   enqueue `finalize_document`.
5. **Finalize** job: stamp each page (normalized top-left coords on the page *as displayed*:
   CropBox ∩ MediaBox with `/Rotate` applied, see CR-001), images fit with aspect ratio, text
   auto-shrinks, checkbox tick; append certificate page(s); write signed file; store sha256;
   audit `signed_file_generated`; enqueue completed emails (attach PDF if < 10 MB).
6. **Decline / Void / Remind**: status changes, emails, audit events.

## Phases
1. Cargo project, config, error envelope, DB pool + migrations, health, tracing.
2. Auth: setup, login/logout/me, profile, bearer extractor, admin guard, rate limits.
3. Users admin + welcome email (mailer + jobs worker land here).
4. Documents: upload/list/get/patch/delete, file download.
5. Recipients + fields.
6. Send, remind, void + emails.
7. Public signing: session, file, complete, decline.
8. PDF finalization: stamping, certificate, completed emails, signed file endpoints.
9. Audit events endpoint; review every audit action from the contract enum.
10. Dockerfile (multi-stage, cargo-chef or dependency caching, slim non-root runtime), README,
    end-to-end curl verification with a real multi-page PDF incl. rotated pages; look at the result.

## Deviations
- **PDF writing**: stamping and the certificate are written straight into `lopdf` content streams
  through a small writer (`pdf/writer.rs`); `printpdf` isn't used. Fonts are DejaVu Sans,
  subset with `subsetter` and embedded as Type0/CIDFontType2 with a ToUnicode CMap.
- **Certificate**: it records the SHA-256 of the original file. The earlier implementation also
  recorded a "signed pages" digest. That digest is dropped because nobody can reproduce it; the
  digest of the final file is stored and emailed instead.
- **`email_sent`**: written by the job once SMTP accepts the signing request, not when the job is
  queued. Its actor is PaperSign (system), with the recipient in `metadata`. Reminders write
  `reminder_sent` when the request is made.
- **Schema**: `fields.document_id` and `documents.voided_at/void_reason` are stored but not
  mapped into Rust structs because nothing reads them back. Emails are unique per document
  through a `lower(email)` index, and users through `lower(email)`.
- **Healthcheck**: the runtime image has no curl, so the binary has a `healthcheck` subcommand
  that the Docker `HEALTHCHECK` runs.
- **Owner completion email**: its button links to `APP_URL`,
  because frontend routes other than `/sign/:token` are not part of the contract.
- **Structure**: the first version was layered (`routes`, `services`, `models`) with most SQL and
  business rules in the route handlers and no owner per table. It is now a modular monolith; the
  modules, their dependencies and how to extend them are described in `README.md`. It stays one
  crate: private submodules and `scripts/check-boundaries.sh` enforce the boundaries, and a cargo
  workspace can come later if compile times or teams ask for it. The HTTP API, schema, job kinds
  and job payloads didn't change.
