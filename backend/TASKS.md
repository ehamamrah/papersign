# Backend Tasks

Check items off as you go. Add new tasks under the right phase.

## 1. Scaffold
- [x] `rails new` in this folder: `--api -d postgresql --skip-test --skip-git --skip-action-cable --skip-kamal` (keep AGENT.md/PLAN.md/TASKS.md)
- [x] Gems: bcrypt, combine_pdf, prawn, rack-cors, (image_processing not needed)
- [x] `config/database.yml` driven by `DATABASE_URL`; Solid Queue in the primary DB (or a second DB on the same server, as long as `db:prepare` sets everything up)
- [x] Active Storage local service at `/rails/storage` in production
- [x] Action Mailer SMTP from env; `default_url_options` from `APP_URL`; `MAIL_FROM`
- [x] CORS for `http://localhost:5173` in development only
- [x] Local Postgres for development (e.g. `docker run -p 5432:5432 postgres:17`)

## 2. Models
- [x] User (validations, downcased unique email, role enum, `has_secure_password`)
- [x] Session (token generation/digest, expiry 30 days, `touch` last_used_at)
- [x] Document (status enum, attachments, owner, scopes `visible_to(user, scope)`)
- [x] Recipient (status enum, token scheme per PLAN.md, `signing_url`)
- [x] Field (type enum, geometry validations incl. x+width ≤ 1, y+height ≤ 1, recipient belongs to same document)
- [x] AuditEvent (+ `AuditEvent.log!(document:, action:, request:, actor:)` helper)

## 3. Auth & base
- [x] `Api::BaseController`: bearer auth, `current_user`, error envelope via `rescue_from` (404/422/409/403/401), `require_admin!`
- [x] `GET/POST /api/setup`
- [x] `POST /api/auth/login`, `DELETE /api/auth/logout`, `GET /api/auth/me` (rate-limit login)
- [x] `PATCH /api/profile`

## 4. Users
- [x] `GET/POST /api/users`, `PATCH/DELETE /api/users/:id` (admin only, self-protection, reassign docs on delete)
- [x] `WelcomeMailer`

## 5. Documents / recipients / fields
- [x] `GET /api/documents` with status/q/scope/pagination + `meta.counts`
- [x] `POST /api/documents` (multipart upload, PDF validation, page_count)
- [x] `GET/PATCH/DELETE /api/documents/:id` (state rules)
- [x] `GET /api/documents/:id/file` and `/signed_file` (`send_data`, correct content type/disposition)
- [x] Recipients `POST/PATCH/DELETE`
- [x] `PUT /api/documents/:id/fields` bulk replace (transaction)
- [x] Serializers matching contract schemas exactly (`DocumentSummary`, `Document`, `Recipient`, `Field`, `User`)

## 6. Sending
- [x] `Documents::Send` service + `POST /send` (not_ready details)
- [x] `SigningRequestMailer` (HTML + text, big CTA button, sender name, document title, optional message)
- [x] `POST /recipients/:id/remind`
- [x] `POST /void` + notify recipients that it was cancelled

## 7. Public signing
- [x] `GET /api/sign/:token` (marks viewed once, computes can_sign/reason)
- [x] `GET /api/sign/:token/file`, `/signed_file`
- [x] `POST /api/sign/:token/complete` via `Signing::Complete` (consent, per-type validation, PNG decode, row lock, sequential progression)
- [x] `POST /api/sign/:token/decline` + notify owner
- [x] Rate limiting on `/sign/*`

## 8. Finalization
- [x] `Pdf::Stamper` (CropBox mapping, rotation, images fit with aspect ratio, text auto-shrink, checkbox ✓)
- [x] `Pdf::Certificate` audit page
- [x] `FinalizeDocumentJob` (store signed file + sha256, audit event, `CompletedMailer` to owner + all signers)

## 9. Audit
- [x] `GET /api/documents/:id/audit_events` (actor name/email from user or recipient)
- [x] Audit events written for every action listed in the contract enum

## 10. Ship
- [x] Production `Dockerfile` (multi-stage, non-root, `EXPOSE 3000`, entrypoint runs `db:prepare`)
- [x] `.dockerignore`
- [x] `README.md` for the backend
- [x] End-to-end curl run: setup → upload real PDF → recipients → fields → send → sign (both signers) → download signed PDF and eyeball it
- [x] Re-read `../contracts/CHANGE_REQUESTS.md`; ack/implement frontend requests

## Discovered along the way
- [x] Redact signing tokens from request log lines; filter signature data from params logging
- [x] Vendor a Unicode font (DejaVu Sans) for stamps and the certificate
- [x] Owner/declined, cancelled (void) and reminder email templates (HTML + text)
- [x] Verify stamping on rotated (90/180/270) and offset-CropBox pages
- [x] CR-001 (rotation semantics) and CR-002 (error details keys) in contracts
