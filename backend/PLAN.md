# Backend Plan

## Architecture

```
            ┌──────────── nginx (frontend container) ────────────┐
browser ──▶ │  /          → Vue SPA                               │
            │  /api/*     → proxy → backend:3000                  │
            └─────────────────────────────────────────────────────┘
                                   │
                    ┌──────────────▼──────────────┐
                    │ Rails 8 API (Puma :3000)    │
                    │  ├ controllers/api/*        │
                    │  ├ services (send, sign,    │
                    │  │   pdf stamp, certificate)│
                    │  ├ mailers                  │
                    │  └ Solid Queue (in Puma)    │
                    └──────┬──────────────┬───────┘
                           │              │
                     PostgreSQL     /rails/storage (Active Storage, volume)
```

## Data model

```
users           id, name, email (unique, downcased), password_digest, role [admin|member], timestamps
sessions        id, user_id, token_digest (unique), expires_at, last_used_at, ip_address, user_agent, timestamps
documents       id, owner_id → users, title, message, status [draft|sent|completed|declined|voided],
                sequential_signing bool, page_count, sent_at, completed_at, voided_at, void_reason,
                signed_file_sha256, timestamps
                has_one_attached :original_file, :signed_file
recipients      id, document_id, name, email, signing_order (≥1), status [pending|sent|viewed|signed|declined],
                token_digest (unique), sent_at, viewed_at, signed_at, declined_at, decline_reason,
                signed_ip, signed_user_agent, timestamps
fields          id, document_id, recipient_id, field_type, page, x, y, width, height (decimal/float),
                required bool, label, value (text), timestamps
                has_one_attached :image  (signature/initials PNG)
audit_events    id, document_id, recipient_id?, user_id?, action, ip_address, user_agent, metadata jsonb, created_at
```

Signing token: generate `SecureRandom.urlsafe_base64(32)` when the recipient is created,
store only its SHA-256 digest. To build `signing_url` later, we need the raw token, so
**derive** it instead: `token = MessageVerifier/HMAC(secret_key_base, "recipient:#{id}:#{salt}")`
with a random per-recipient `token_salt` column. Look up by digest of the presented token.
(Allowed: any scheme that keeps the token unguessable, reproducible for the owner, and not stored in plain text.)

## Key flows

1. **Upload**: `POST /documents` (multipart). Verify `%PDF-` magic + parse with CombinePDF, read
   page count, store original. Audit `document_created`.
2. **Edit**: recipients CRUD + `PUT /fields` (bulk upsert/delete in a transaction). Draft only.
3. **Send**: `Documents::Send` validates readiness (`not_ready` 422 with details), sets status,
   marks the first eligible recipients `sent`, enqueues `SigningRequestMailer` per recipient,
   audit `document_sent` + `email_sent`.
4. **Sign**: `GET /sign/:token` marks viewed. `POST /complete` → `Signing::Complete`:
   lock document row, validate values per type, decode PNGs into field images, set recipient
   signed (+ IP/UA). If sequential and the group is done → send the next group. If everyone
   signed → document completed, enqueue `FinalizeDocumentJob`.
5. **Finalize**: `Pdf::Stamper` builds one Prawn overlay page per original page (same CropBox
   size; handle `/Rotate`), draws images/text in mapped coords (contract README: normalized,
   top-left origin), merges with CombinePDF; `Pdf::Certificate` appends the audit page
   (document title, id, recipients with signed_at/IP/UA, event log, SHA-256 of the stamped
   content). Store `signed_file` + `signed_file_sha256`. Email the owner and all signers
   (`CompletedMailer`, PDF attached if < 10 MB, else link-only). Audit `signed_file_generated`.
6. **Decline / Void**: status changes, emails, audit events. Tokens of a voided doc → `can_sign=false, reason=voided`.

## Phases
1. Scaffold Rails app, gems, config (DB, Active Storage, Solid Queue in Puma, mailer from env, CORS for dev).
2. Models + migrations + seeds (none required, setup endpoint creates the first admin).
3. Auth: setup, login/logout/me, profile, base controller with error envelope + `current_user`.
4. Users admin.
5. Documents, recipients, fields, files.
6. Send + mailers (HTML + text templates, clean branded layout, mobile-friendly button).
7. Public signing endpoints + rate limiting.
8. Finalization: PDF stamping, certificate, completed emails.
9. Audit events endpoint, void, remind, decline.
10. Dockerfile, entrypoint, README. Verify end-to-end with curl against a real PDF.
