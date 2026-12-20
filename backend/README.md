# PaperSign backend

Rails 8.1 API (Ruby 4.0) for PaperSign, a self-hosted e-signature app. It implements
`../contracts/openapi.yaml`: accounts, documents, recipients, fields, public signing links,
email delivery and the final signed PDF with an audit certificate.

- PostgreSQL 17 for data and for background jobs (Solid Queue runs inside Puma).
- Active Storage on the local disk (`/rails/storage` in the container) for PDFs.
- `combine_pdf` + `prawn` to stamp signatures and append the certificate page.

## Run locally

Requirements: Ruby 4.0.5, Bundler, Docker (for Postgres and an SMTP catcher).

```sh
# Postgres on port 5433 (database.yml defaults to localhost:5433, postgres/postgres)
docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine
# Optional: catch emails at http://localhost:8025
docker run -d --name papersign-dev-mail -p 1025:1025 -p 8025:8025 axllent/mailpit

bundle install
bin/rails db:prepare

SOLID_QUEUE_IN_PUMA=true \
APP_URL=http://localhost:5173 \
SMTP_ADDRESS=localhost SMTP_PORT=1025 \
bin/rails server -p 3000
```

On macOS, export `OBJC_DISABLE_INITIALIZE_FORK_SAFETY=YES` (and if needed `PGGSSENCMODE=disable`)
before starting the server: Solid Queue forks worker processes, which the Objective-C runtime
otherwise aborts.

Without `SMTP_ADDRESS`, development writes emails to `tmp/mails/`. Without
`SOLID_QUEUE_IN_PUMA`, run `bin/jobs` in a second terminal, or emails and the signed PDF are
never processed.

The first account is created through the API (`POST /api/setup`, or the frontend's setup screen).

CORS allows the Vite dev server (`http://localhost:5173`) in development only. In production
the frontend's nginx proxies `/api` to this service, so requests are same-origin.

## Docker

```sh
docker build -t papersign-backend .
docker run -p 3000:3000 \
  -e SECRET_KEY_BASE=$(openssl rand -hex 64) \
  -e DATABASE_URL=postgres://user:pass@db:5432/papersign_production \
  -e APP_URL=https://sign.example.com \
  -e SOLID_QUEUE_IN_PUMA=true \
  -v papersign_storage:/rails/storage \
  papersign-backend
```

The container runs as a non-root user, listens on port 3000, runs `db:prepare` on boot (creating
the database, the app tables and the Solid Queue tables), logs to stdout and answers health checks
on `GET /up`. See `../docker-compose.yml` for the full stack.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `RAILS_ENV` | yes (prod) | `production` in the image |
| `SECRET_KEY_BASE` | yes (prod) | Signs cookies and derives signing-link tokens. **Changing it invalidates every outstanding signing link.** |
| `DATABASE_URL` | yes (prod) | PostgreSQL connection URL |
| `APP_URL` | yes | Public URL of the app, used for signing links in emails (e.g. `https://sign.example.com`) |
| `MAIL_FROM` | no | Sender address, e.g. `PaperSign <no-reply@example.com>`. Signing requests are sent as `"<Owner> via PaperSign" <address>` with `Reply-To` set to the owner. |
| `SMTP_ADDRESS` | no | SMTP host. If unset in production, emails are only logged, but owners can still copy signing links from the UI. |
| `SMTP_PORT` | no | Default `587` |
| `SMTP_USERNAME`, `SMTP_PASSWORD` | no | Only used when a username is set |
| `SMTP_DOMAIN` | no | HELO domain |
| `SMTP_AUTHENTICATION` | no | `plain`, `login` or `cram_md5` |
| `SMTP_ENABLE_STARTTLS` | no | `true` to require STARTTLS |
| `SOLID_QUEUE_IN_PUMA` | yes | `true` to run background jobs inside the web process |
| `RAILS_LOG_TO_STDOUT` | no | Logs always go to stdout in production |
| `RAILS_LOG_LEVEL` | no | Default `info` |
| `RAILS_MAX_THREADS` | no | Puma threads (default 3) |
| `FORCE_SSL` | no | `true` to redirect to HTTPS and send HSTS. Leave unset when TLS terminates at a proxy that talks plain HTTP to nginx. |
| `STORAGE_PATH` | no | Override where files are stored (default `storage/`, i.e. `/rails/storage` in the image) |

## How it works

- **Auth**: `has_secure_password`; login returns a random 32-byte bearer token. Only its SHA-256
  digest is stored (`sessions.token_digest`). Tokens expire after 30 days; logout deletes the session.
  Changing your password signs out your other sessions.
- **Access**: members see only their own documents. Admins see everyone's documents in the list
  with `scope=all` and can open any document by id. Anything else is a 404.
- **Signing links**: each recipient has a random salt; the token is
  `HMAC-SHA256(key derived from SECRET_KEY_BASE, salt)` (32 bytes, URL-safe base64). The owner
  can always rebuild the link, but only the token's SHA-256 digest is stored and used for lookups.
- **Uploads**: must start with `%PDF-`, be at most 20 MB and parse with CombinePDF (encrypted or
  damaged files are rejected).
- **Signing**: `POST /api/sign/:token/complete` locks the document row, validates every value
  (PNG data URLs are decoded and checked), marks the recipient signed and, with sequential signing,
  emails the next `signing_order` group. The last signer completes the document and enqueues
  `FinalizeDocumentJob`.
- **Final PDF**: `Pdf::Stamper` draws each value on its page. Coordinates are normalized to the
  CropBox as displayed (top-left origin, `/Rotate` applied, as in pdf.js). `Pdf::Certificate`
  appends an audit certificate listing signers, IPs, user agents, the event log and the SHA-256 of
  the original file and of the stamped pages. The SHA-256 of the complete file is stored in
  `signed_file_sha256` and included in the completion email, which attaches the PDF when it is
  under 10 MB.
- **Rate limits** (per IP, in-memory): login 10 per 3 min (and 20 per hour per email), setup 10/min,
  public signing endpoints 120/min, with submit/decline at 15/min.
- **Logs**: passwords, tokens, signature data and the `Authorization` header are filtered, and
  signing tokens are removed from request paths in the log.

## Code map

```
app/controllers/api/        one controller per resource, plus signing_controller (public)
app/serializers/serializer.rb  JSON shapes from the contract
app/services/documents/     Send, Void, NotifyRecipients
app/services/signing/       Status (can_sign/reason), Complete, Decline, FieldValue
app/services/pdf/           Stamper, Certificate, Fonts
app/jobs/finalize_document_job.rb
app/mailers/                SigningRequestMailer, OwnerMailer, CompletedMailer, WelcomeMailer
vendor/fonts/               DejaVu Sans (Unicode text in stamps and certificate; see LICENSE)
```
