# Backend Tasks (Rust)

Check items off as you go. Add new tasks under the right phase. Commit after each meaningful
step and push after each phase (see AGENT.md "Git").

## 1. Foundation
- [ ] `cargo new` (bin) in this folder; keep AGENT.md/PLAN.md/TASKS.md; `.gitignore` (`target/`, `.env`, `data/`)
- [ ] `config.rs` from env (with defaults + validation of SECRET_KEY/APP_URL)
- [ ] `error.rs`: `AppError` → `{error:{code,message,details}}` with contract HTTP statuses; JSON rejection + 404 fallback mapped too
- [ ] sqlx pool, embedded migrations for all tables (PLAN.md), run on boot
- [ ] `GET /health`, tracing (JSON when `RUST_LOG_FORMAT=json` or in release), request ids, dev CORS for `http://localhost:3000`
- [ ] Local Postgres for dev: `docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine`

## 2. Auth
- [ ] Session tokens (generate, digest, expiry), `AuthUser` extractor, `AdminUser` extractor
- [ ] `GET/POST /api/setup`
- [ ] `POST /api/auth/login` (rate-limited), `DELETE /api/auth/logout`, `GET /api/auth/me`
- [ ] `PATCH /api/profile` (current_password rule)

## 3. Users, mail, jobs
- [ ] `jobs` worker (claim with `SKIP LOCKED`, retry with backoff, max attempts), graceful shutdown
- [ ] Mailer (`lettre`, SMTP_SECURITY modes), shared HTML layout + text versions
- [ ] `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` (admin only, no self demote/delete, reassign documents on delete)
- [ ] Welcome email

## 4. Documents
- [ ] Storage module (atomic writes, paths per document)
- [ ] `POST /api/documents` multipart (PDF validation, page_count, sha256, default title from file name)
- [ ] `GET /api/documents` (status, q on title + recipient name/email, scope, pagination, `meta.counts`)
- [ ] `GET/PATCH/DELETE /api/documents/:id` (state rules: 409 `invalid_state`)
- [ ] `GET /api/documents/:id/file`, `/signed_file` (content-type, disposition, 404 until ready)
- [ ] Serializers exactly matching `DocumentSummary`, `Document`, `Recipient` (incl. `signing_url` rules), `Field`, `User`

## 5. Recipients & fields
- [ ] Recipients `POST/PATCH/DELETE` (draft only, deleting removes their fields)
- [ ] `PUT /api/documents/:id/fields` transactional bulk replace with CR-002 error keys

## 6. Sending
- [ ] `POST /send` with `not_ready` details; sequential first group only
- [ ] Signing request email (big CTA button, sender name, title, optional message)
- [ ] `POST /recipients/:id/remind`, `POST /void` (+ cancellation email)

## 7. Public signing
- [ ] `GET /api/sign/:token` (viewed once, `can_sign`/`reason`)
- [ ] `GET /api/sign/:token/file`, `/signed_file`
- [ ] `POST /api/sign/:token/complete` (consent, per-type validation, PNG data-URL decode check, row lock, sequential progression, completion)
- [ ] `POST /api/sign/:token/decline` (+ owner email)
- [ ] Rate limiting on `/api/sign/*`, token redaction in logs

## 8. Finalization
- [ ] Page geometry helper: effective box (CropBox ∩ MediaBox) + `/Rotate` → transform from normalized top-left coords
- [ ] Stamper: images (alpha via SMask, fit + center), text (embedded Unicode font, auto-shrink), checkbox tick
- [ ] Certificate page(s): title, document id, original sha256, recipients (signed_at, IP, UA), event log
- [ ] `finalize_document` job: write signed file + sha256, audit, completed emails (attach if < 10 MB)

## 9. Audit
- [ ] `GET /api/documents/:id/audit_events`
- [ ] Every action in the contract enum is written somewhere

## 10. Ship
- [ ] `Dockerfile` (multi-stage, dependency caching, `debian:bookworm-slim` or distroless runtime, non-root, `EXPOSE 8000`, ca-certificates, fonts bundled)
- [ ] `.dockerignore`
- [ ] `README.md`
- [ ] `cargo clippy -- -D warnings` and `cargo fmt --check` clean
- [ ] End-to-end curl run (dev and in the Docker image): setup → upload multi-page PDF (incl. rotated + offset CropBox pages) → 2 recipients (sequential) → fields of all 7 types → send → both sign → signed PDF; render pages to PNG and look at them
- [ ] Remove dev containers/servers; re-read `../contracts/CHANGE_REQUESTS.md`
