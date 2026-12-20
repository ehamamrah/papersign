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

## Implementation notes and deviations

- **Gems on Ruby 4.0**: rails 8.1, pg, puma, bcrypt, solid_queue, combine_pdf 1.0.31, prawn 2.5,
  prawn-table and rack-cors all work on Ruby 4.0.5 unchanged; no substitutes were needed.
  `image_processing`, `solid_cache` and `jbuilder` are not used (plain serializer module instead).
- **Single database**: the Solid Queue schema is a regular migration in the primary DB
  (`db/migrate/*_create_solid_queue_tables.rb`), so `db:prepare` sets everything up. Cache and
  rate-limit store: `:memory_store` (single node).
- **Signing token**: `HMAC-SHA256(key_generator("papersign/recipient-signing-token"), token_salt)`;
  it doesn't depend on the record id, so the digest is set before insert. Rotating
  `SECRET_KEY_BASE` invalidates outstanding links.
- **Signature images**: stored as the normalized PNG data URL in `fields.value` (the contract
  returns that value anyway) instead of a separate `has_one_attached :image`. Max 2 MB decoded;
  validated with Prawn's PNG parser at submit time, so stamping can't fail on them later.
- **Audit events** also snapshot `actor_name` / `actor_email`, so the trail survives user deletion.
  `email_sent` events for the next sequential group have no actor (system).
- **Admins** can open/act on any document by id; `scope=all` only matters for the list.
- **Rotation**: coordinates are relative to the page as displayed (`/Rotate` applied, CropBox
  clipped to MediaBox), drawn through one `cm` transform per page. Raised as CR-001 for the frontend
  to confirm.
- **Hashes**: the certificate shows SHA-256 of the original upload and of the stamped pages (the
  final file can't contain its own hash); `signed_file_sha256` is the hash of the complete file and
  is included in the completion email.
- **Required checkboxes**: per the contract ("non-empty value"), `"false"` satisfies a required
  checkbox; the frontend decides whether to force it checked.
- **Recipients**: email unique per document; `signing_order` 1..100.
- **HTTPS**: `force_ssl` is opt-in via `FORCE_SSL=true`, since the app normally sits behind the
  frontend's nginx over plain HTTP.
- **Fonts**: DejaVu Sans is vendored in `vendor/fonts` (permissive Bitstream Vera license) for
  Unicode names in stamps and on the certificate. Checkbox ticks are vector strokes.
- **macOS dev**: `OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES` is needed when running Solid Queue in Puma.
