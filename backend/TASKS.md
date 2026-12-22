# Backend Tasks (Rust)

Check items off as you go. Add new tasks under the right phase. Commit after each meaningful
step and push the branch after each phase (see AGENT.md "Git").

## 1. Foundation
- [x] `cargo new` (bin) in this folder; keep AGENT.md/PLAN.md/TASKS.md; `.gitignore` (`target/`, `.env`, `data/`)
- [x] `config.rs` from env (with defaults + validation of SECRET_KEY/APP_URL)
- [x] `error.rs`: `AppError` → `{error:{code,message,details}}` with contract HTTP statuses; JSON rejection + 404 fallback mapped too
- [x] sqlx pool, embedded migrations for all tables (PLAN.md), run on boot
- [x] `GET /health`, tracing (JSON when `RUST_LOG_FORMAT=json` or in release), request ids, dev CORS for `http://localhost:3000`
- [x] Local Postgres for dev: `docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine`

## 2. Auth
- [x] Session tokens (generate, digest, expiry), `AuthUser` extractor, `AdminUser` extractor
- [x] `GET/POST /api/setup`
- [x] `POST /api/auth/login` (rate-limited), `DELETE /api/auth/logout`, `GET /api/auth/me`
- [x] `PATCH /api/profile` (current_password rule)

## 3. Users, mail, jobs
- [x] `jobs` worker (claim with `SKIP LOCKED`, retry with backoff, max attempts), graceful shutdown
- [x] Mailer (`lettre`, SMTP_SECURITY modes), shared HTML layout + text versions
- [x] `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` (admin only, no self demote/delete, reassign documents on delete)
- [x] Welcome email

## 4. Documents
- [x] Storage module (atomic writes, paths per document)
- [x] `POST /api/documents` multipart (PDF validation, page_count, sha256, default title from file name)
- [x] `GET /api/documents` (status, q on title + recipient name/email, scope, pagination, `meta.counts`)
- [x] `GET/PATCH/DELETE /api/documents/:id` (state rules: 409 `invalid_state`)
- [x] `GET /api/documents/:id/file`, `/signed_file` (content-type, disposition, 404 until ready)
- [x] Serializers exactly matching `DocumentSummary`, `Document`, `Recipient` (incl. `signing_url` rules), `Field`, `User`

## 5. Recipients & fields
- [x] Recipients `POST/PATCH/DELETE` (draft only, deleting removes their fields)
- [x] `PUT /api/documents/:id/fields` transactional bulk replace with CR-002 error keys

## 6. Sending
- [x] `POST /send` with `not_ready` details; sequential first group only
- [x] Signing request email (big CTA button, sender name, title, optional message)
- [x] `POST /recipients/:id/remind`, `POST /void` (+ cancellation email)

## 7. Public signing
- [x] `GET /api/sign/:token` (viewed once, `can_sign`/`reason`)
- [x] `GET /api/sign/:token/file`, `/signed_file`
- [x] `POST /api/sign/:token/complete` (consent, per-type validation, PNG data-URL decode check, row lock, sequential progression, completion)
- [x] `POST /api/sign/:token/decline` (+ owner email)
- [x] Rate limiting on `/api/sign/*`, token redaction in logs

## 8. Finalization
- [x] Page geometry helper: effective box (CropBox ∩ MediaBox) + `/Rotate` → transform from normalized top-left coords
- [x] Stamper: images (alpha via SMask, fit + center), text (embedded Unicode font, auto-shrink), checkbox tick
- [x] Certificate page(s): title, document id, original sha256, recipients (signed_at, IP, UA), event log
- [x] `finalize_document` job: write signed file + sha256, audit, completed emails (attach if < 10 MB)

## 9. Audit
- [x] `GET /api/documents/:id/audit_events`
- [x] Every action in the contract enum is written somewhere

## 10. Ship
- [x] `Dockerfile` (multi-stage, dependency caching, `debian:bookworm-slim` or distroless runtime, non-root, `EXPOSE 8000`, ca-certificates, fonts bundled)
- [x] `.dockerignore`
- [x] `README.md`
- [x] `cargo clippy -- -D warnings` and `cargo fmt --check` clean
- [x] End-to-end curl run (dev and in the Docker image): setup → upload multi-page PDF (incl. rotated + offset CropBox pages) → 2 recipients (sequential) → fields of all 7 types → send → both sign → signed PDF; render pages to PNG and look at them
- [x] Remove dev containers/servers; re-read `../contracts/CHANGE_REQUESTS.md`

## Discovered
- [x] PDF Info /Title as UTF-16BE for non-ASCII titles
- [x] Email HTML escaping keeps URLs readable; `nl2br` filter for the sender's message
- [x] Docker build: invalidate the dummy-main fingerprint so the real binary is built
- [x] `healthcheck` subcommand for the runtime image

## 11. Modular monolith
- [x] `platform/`: technical code only; `FileStorage` and `MailTransport` traits
- [x] Job queue that knows no job kind (`Job`, `JobHandler`, `JobRegistry`); kinds and payloads unchanged
- [x] `audit`, `accounts`, `documents`, `signing`, `finalization`, `notifications`, each owning its tables
- [x] Status machine in `documents/status.rs`
- [x] Ports and document events, wired in `app/mod.rs`; no shared `AppState`
- [x] `scripts/check-boundaries.sh`
- [x] Same behaviour as before, compared end to end against the previous binary
- [x] Run `scripts/check-boundaries.sh` in CI
