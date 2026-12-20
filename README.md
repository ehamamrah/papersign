# PaperSign

**Self-hosted, open-source document signing.**

Upload a PDF and drag signature, date, text and checkbox fields onto it. Send it to one or
more people, who can sign from any device. PaperSign emails the invitations and records every
step in an audit trail. It stores the final signed PDF with an audit certificate appended and
a SHA-256 fingerprint. Your documents stay on your own server.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Backend: Rust](https://img.shields.io/badge/backend-Rust%20%C2%B7%20Axum-orange)
![Frontend: Next.js](https://img.shields.io/badge/frontend-Next.js%20%C2%B7%20React-black)
![Database: PostgreSQL](https://img.shields.io/badge/database-PostgreSQL%2017-336791)

---

## Contents

- [Features](#features)
- [Quick start](#quick-start-docker)
- [Configuration](#configuration)
- [Production deployment](#production-deployment)
- [Architecture](#architecture)
- [Security model](#security-model)
- [Performance and scaling](#performance-and-scaling)
- [Operations](#operations-backups-upgrades-logs)
- [Local development](#local-development)
- [Troubleshooting](#troubleshooting)
- [Known limitations](#known-limitations)
- [Legal note](#legal-note) · [License](#license)

## Features

| | |
|---|---|
| **Visual editor** | Drag fields onto any page, then move, resize and assign them to recipients (color-coded). Keyboard shortcuts: Ctrl/⌘+S to save, Ctrl/⌘+D to duplicate, arrow keys to nudge |
| **Field types** | Signature, initials, date, text, name, email, checkbox (each required or optional) |
| **Multiple recipients** | Parallel signing, or sequential by signing order |
| **Mobile-first signing** | A guided "next field" flow. Draw or type your signature. No account needed |
| **Email** | Invitations, reminders, cancellation, decline and completion notices over any SMTP provider. The completion email attaches the signed PDF |
| **Audit trail** | Every view, signature, decline and email, with IP and user agent. It is also printed as a certificate inside the final PDF |
| **Tamper evidence** | SHA-256 of the original and of the signed file, recorded and shown on the certificate |
| **Team accounts** | Admins manage members. Members only see their own documents |
| **One-command deploy** | `docker compose up -d` brings up the database, backend, frontend and edge proxy |

## Quick start (Docker)

Requirements: Docker with the Compose plugin.

```bash
git clone https://github.com/ehamamrah/papersign.git
cd papersign
cp .env.example .env

# Fill in the two required secrets:
sed -i.bak "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 32)/" .env
sed -i.bak "s/^SECRET_KEY=.*/SECRET_KEY=$(openssl rand -hex 64)/" .env && rm .env.bak

docker compose up -d --build
docker compose --profile mail up -d      # optional: local mail catcher at http://localhost:8025
```

Open **http://localhost:8080** and create the first admin account. The first visitor to an
empty instance becomes its admin, so do this right away.

Check that everything is healthy:

```bash
docker compose ps                         # all services "healthy" / "running"
curl -s localhost:8080/api/setup          # {"data":{"needs_setup":false}} once set up
```

## Configuration

All settings go in `.env` next to `docker-compose.yml`.

| Variable | Required | Default | Description |
|---|---|---|---|
| `POSTGRES_PASSWORD` | ✅ | | Database password (`openssl rand -hex 32`) |
| `SECRET_KEY` | ✅ | | At least 64 hex chars (`openssl rand -hex 64`). Signs recipient links. **Keep it stable and secret:** changing it breaks every signing link already sent |
| `APP_URL` | | `http://localhost:8080` | Public URL people use. Used in email links. Must be `https://…` in production |
| `HTTP_PORT` | | `8080` | Host port the proxy listens on |
| `MAIL_FROM` | | `PaperSign <no-reply@localhost>` | Sender address. Emails show `"<Sender> via PaperSign"` with Reply-To set to the sender |
| `SMTP_HOST` | | `mailpit` | Empty = emails are logged and dropped |
| `SMTP_PORT` | | `1025` | |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | | | |
| `SMTP_SECURITY` | | `none` | `none`, `starttls` (port 587) or `tls` (port 465) |
| `DATABASE_MAX_CONNECTIONS` | | `20` | Backend connection pool size |
| `JOB_CONCURRENCY` | | `4` | Emails and PDF builds processed in parallel |
| `RUST_LOG` | | `info` | Log filter, e.g. `info,sqlx=warn` |

More backend options (CORS, log format, bind address) are in [`backend/README.md`](backend/README.md#configuration).

## Production deployment

PaperSign speaks plain HTTP on `HTTP_PORT`. Put it behind a reverse proxy that terminates TLS,
such as Caddy, Traefik, nginx or a cloud load balancer.

Checklist:

- [ ] **TLS:** serve over `https://` and set `APP_URL` to that URL. Enable HSTS at your TLS proxy
      (`Strict-Transport-Security: max-age=31536000`).
- [ ] **Secrets:** generate `POSTGRES_PASSWORD` and `SECRET_KEY` randomly and store them in a
      password manager. Never commit `.env` (it is already in `.gitignore`).
- [ ] **Email deliverability:** use a real SMTP provider. Set up SPF, DKIM and DMARC for the
      `MAIL_FROM` domain, or signing invitations will land in spam.
- [ ] **First admin:** complete setup right after the first deploy.
- [ ] **Backups:** back up both the `db_data` and `storage` volumes ([see below](#backups)). One
      without the other is not a usable backup.
- [ ] **Exposure:** publish only the proxy port. The backend (8000), frontend (3000) and
      database (5432) must stay on the internal Docker network, as `docker-compose.yml` already
      does.
- [ ] **Remove mailpit** (don't use `--profile mail`) and point `SMTP_*` at your provider.
- [ ] **Single backend instance**, unless you accept per-instance rate limits ([see below](#known-limitations)).

Minimal Caddy example (automatic HTTPS):

```caddyfile
sign.example.com {
    reverse_proxy localhost:8080
    header Strict-Transport-Security "max-age=31536000; includeSubDomains"
}
```

## Architecture

```
                        ┌──────────────── internal Docker network ────────────────┐
browser ──HTTPS──▶ TLS ──▶ proxy (nginx) ──┬── /api/* ──▶ backend  (Rust · Axum · SQLx) ──┬─▶ PostgreSQL
           proxy        │  gzip, routing    │                │  job worker (emails, PDFs)  └─▶ storage volume (PDFs)
                        │                   └── /*     ──▶ frontend (Next.js · React)     │
                        └─────────────────────────────────────────────────────────────────┘
```

| Path | What |
|---|---|
| [`contracts/`](contracts/) | OpenAPI contract between backend and frontend, the change-request protocol and the changelog |
| [`backend/`](backend/) | Rust API: auth, documents, signing, emails, durable background jobs, PDF stamping and the certificate |
| [`frontend/`](frontend/) | Next.js app: dashboard, drag-and-drop editor, mobile signing page, team admin |
| [`proxy/`](proxy/) | nginx edge proxy: `/api` → backend, everything else → frontend |

**Life of a document:** upload (draft) → add recipients and place fields → **send** (recipients
are emailed a unique link) → each recipient views and signs (or declines) → when everyone has
signed, the document is **completed**. A background job then stamps the values into the PDF,
appends the audit certificate, stores the file with its SHA-256 and emails everyone a copy.
The sender can **void** a document that is out for signature, which kills the links.

## Security model

- **Accounts:** passwords hashed with Argon2id. Sessions are 30-day bearer tokens and only their
  SHA-256 is stored. Changing your password signs out your other sessions, and an admin
  resetting someone's password signs them out everywhere.
- **Signing links:** `base64url(HMAC-SHA256(SECRET_KEY, recipient id + random salt))`. They are
  unguessable (256 bits), stored only as a digest, compared in constant time, and stop working
  when a document is voided, declined or completed. The signing page sends no `Referer` header,
  so the link never leaks to other sites, and tokens are redacted from logs.
- **Authorization:** members can only reach their own documents. Anything else returns 404, so
  even the existence of other documents is hidden. Admin-only endpoints return 403 for members.
  The last administrator can't be demoted or deleted, even by concurrent requests.
- **Uploads:** PDF only (magic bytes plus a full parse), up to 20 MB and 500 fields per
  document. Signature images must be valid PNGs (2 MB, 5000×5000 px max).
- **Abuse limits:** login, setup, signing endpoints, reminders (3 per recipient per hour) and
  uploads are rate limited. A client can't spoof its IP to get around this: forwarding headers
  are only trusted from the internal proxy.
- **Headers:** the frontend sends a strict Content-Security-Policy, `X-Frame-Options: DENY` and a
  `Permissions-Policy`. API responses are `no-store` with a deny-all CSP.
- **Containers:** they run as non-root with `no-new-privileges`. The backend's filesystem is
  read-only except for its data volume.
- **Integrity:** every state change and its audit row are written in one transaction. Document
  rows are locked during transitions, so two signers finishing at the same moment complete the
  document exactly once.

Found a vulnerability? Please report it privately to the maintainer instead of opening a
public issue.

## Performance and scaling

A single small VM (2 vCPU, 2 GB RAM) comfortably serves a team. Design choices that keep it fast:

- **No N+1 queries.** Lists batch-load related rows, and multi-row writes are single `UNNEST`
  statements.
- **Indexed search.** The dashboard search uses PostgreSQL trigram (`pg_trgm`) indexes. Per-owner
  listing and counters use composite indexes.
- **Streaming:** PDFs stream from disk to the browser, without loading whole files into memory
  or buffering them in the proxy.
- **Background work:** emails and PDF generation run in a durable Postgres-backed queue,
  `JOB_CONCURRENCY` at a time, with retries and backoff. Nothing is lost on restart.
- **Bounded CPU and memory:** password hashing is capped at one per CPU core, and PDF work runs
  on a blocking thread pool, so request handling stays responsive.
- **Housekeeping:** expired sessions and old finished jobs are purged hourly.
- **Frontend:** PDFs are fetched once per page view and cached in memory. Pages render lazily
  near the viewport at the device pixel ratio, and text responses are gzip-compressed.

To handle more load: raise `JOB_CONCURRENCY` for heavy email traffic, and raise
`DATABASE_MAX_CONNECTIONS` (staying under Postgres's `max_connections`) for many concurrent
users.

## Operations: backups, upgrades, logs

### Backups

```bash
# Database (consistent online dump)
docker compose exec -T db pg_dump -U papersign -Fc papersign > papersign-$(date +%F).dump

# Files (original and signed PDFs)
docker run --rm -v papersign_storage:/data -v "$PWD":/backup alpine \
  tar czf /backup/papersign-storage-$(date +%F).tar.gz -C /data .
```

Restore:

```bash
docker compose exec -T db pg_restore -U papersign -d papersign --clean < papersign-YYYY-MM-DD.dump
docker run --rm -v papersign_storage:/data -v "$PWD":/backup alpine \
  tar xzf /backup/papersign-storage-YYYY-MM-DD.tar.gz -C /data
```

Keep the `SECRET_KEY` with your backups: without it, restored signing links won't work.

### Upgrades

```bash
git pull
docker compose up -d --build     # database migrations run automatically when the backend starts
```

### Logs and health

```bash
docker compose logs -f backend   # JSON logs; signing tokens are redacted
curl -s localhost:8080/api/setup # proxy → backend round trip
```

Every response has an `x-request-id` header, and the same id appears in the backend logs. The
backend container's healthcheck calls `GET /health`, which also checks the database.

## Local development

See [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md). In short:

```bash
# 1. Postgres + mail catcher
docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine
docker run -d --name papersign-dev-mail -p 1025:1025 -p 8025:8025 axllent/mailpit

# 2. Backend on :8000
cd backend
DATABASE_URL=postgres://postgres:postgres@localhost:5433/postgres \
SECRET_KEY=$(openssl rand -hex 64) APP_URL=http://localhost:3000 STORAGE_DIR=./data \
SMTP_HOST=localhost SMTP_PORT=1025 cargo run

# 3. Frontend on :3000 (rewrites /api to the backend)
cd frontend && npm install && npm run dev
```

No backend handy? `NEXT_PUBLIC_MOCK_API=true npm run dev` runs the frontend against an
in-memory mock.

Before committing: `cargo fmt && cargo clippy -- -D warnings` (backend) and `npm run lint &&
npm run typecheck` (frontend).

### How this repo is organized

The backend and frontend are two independent workstreams that only talk through
[`contracts/openapi.yaml`](contracts/openapi.yaml). Each has its own brief (`AGENT.md`), plan
(`PLAN.md`) and task list (`TASKS.md`). Contract changes go through
[`contracts/CHANGE_REQUESTS.md`](contracts/CHANGE_REQUESTS.md) and are logged in
[`contracts/CHANGELOG.md`](contracts/CHANGELOG.md).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Backend exits with `SECRET_KEY must be at least 64 hex characters` | Generate one with `openssl rand -hex 64` |
| Emails never arrive | `docker compose logs backend \| grep -i smtp`. With the default config they go to mailpit (`--profile mail`, http://localhost:8025). Check `SMTP_SECURITY` matches the port |
| Links in emails point to `localhost` | Set `APP_URL` to your public URL and restart the backend |
| Signing links say "not valid" after a redeploy | `SECRET_KEY` changed. Restore the previous value |
| "Too many requests" | A rate limit was hit. Wait for the window to pass (≤ 1 hour) |
| Upload rejected | It must be an unencrypted PDF (permission-only encryption is fine) of at most 20 MB |
| "The signed PDF is not available yet" | It's generated in the background within seconds. If it persists, check `docker compose logs backend` for `finalize` errors |

## Known limitations

- **Rate limits are per backend instance (in memory).** Running several backend replicas
  multiplies the effective limits. The job queue itself is safe to run on many instances.
- **The browser keeps the session token in `localStorage`.** The strict CSP is the
  mitigation. Moving to `HttpOnly` cookies with CSRF protection is on the roadmap.
- **No built-in password reset by email yet.** An admin can set a new password from the Team page.
- **Signatures are "simple electronic signatures"** (see below). The signed PDF has no
  certificate-based (PAdES) digital signature.

## Legal note

Electronic signatures are legally recognized in many jurisdictions (e.g. ESIGN/UETA in the US,
eIDAS "simple electronic signatures" in the EU), but requirements vary by country and document
type. PaperSign is provided as-is, without warranty. Check what applies to your use case.

## License

[MIT](LICENSE)
