# PaperSign

A self-hosted, open-source document signing platform.

Upload a PDF, place signature, date, text and checkbox fields with a visual
drag-and-drop editor, and send it to one or more people to sign from any device.
PaperSign emails the invitations, tracks every step in an audit trail, and stores
the final signed PDF, with an appended audit certificate and a SHA-256 fingerprint.

## Features

- **Visual editor**: drag fields onto any page, then move, resize and assign them to recipients (color-coded)
- **Field types**: signature, initials, date, text, name, email, checkbox
- **Multiple recipients**: parallel or sequential signing order
- **Mobile-first signing**: guided "next field" flow, draw or type your signature
- **Email invitations, reminders and completion notices** over any SMTP provider
- **Audit trail**: views, signatures, IPs and user agents, plus a certificate page in the final PDF
- **Team accounts**: admins and members
- **One command deploy** with Docker Compose

## Quick start (Docker)

```bash
git clone https://github.com/ehamamrah/papersign.git
cd papersign
cp .env.example .env
# set POSTGRES_PASSWORD and SECRET_KEY (openssl rand -hex 64), APP_URL, SMTP_*
docker compose up -d --build
# optional local mail catcher at http://localhost:8025
docker compose --profile mail up -d
```

Open `http://localhost:8080` and create the first admin account.

For production, put PaperSign behind a TLS-terminating reverse proxy (Caddy, Traefik,
nginx) pointing at `HTTP_PORT`, set `APP_URL` to the public `https://` URL, and configure
a real SMTP provider. Back up the `db_data` and `storage` volumes.

## Architecture

```
browser ──▶ proxy (nginx) ──┬── /api/* ──▶ backend  (Rust · Axum · SQLx) ──┬─▶ PostgreSQL
                            │                                              └─▶ storage volume (PDFs)
                            └── /*     ──▶ frontend (Next.js · Tailwind CSS)
```

| Path | What |
|------|------|
| [`contracts/`](contracts/) | OpenAPI contract between backend and frontend, plus the change-request protocol |
| [`backend/`](backend/) | Rust (Axum, SQLx, Tokio) API: auth, documents, signing, emails, background jobs, PDF stamping |
| [`frontend/`](frontend/) | Next.js + React + Tailwind CSS: dashboard, drag-and-drop editor, mobile signing |
| [`proxy/`](proxy/) | nginx edge proxy routing `/api` to the backend and everything else to the frontend |

## How this repo is developed

The backend and frontend are built as two independent workstreams that only talk
through [`contracts/openapi.yaml`](contracts/openapi.yaml). Each has its own brief
(`AGENT.md`), plan (`PLAN.md`) and task list (`TASKS.md`). Contract changes go
through [`contracts/CHANGE_REQUESTS.md`](contracts/CHANGE_REQUESTS.md) and are logged
in [`contracts/CHANGELOG.md`](contracts/CHANGELOG.md).

## Local development

See [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md).
In short: run Postgres, `cargo run` in `backend/` (port 8000), and `npm run dev` in `frontend/`
(port 3000; Next.js rewrites `/api` to the backend).

## Legal note

Electronic signatures are legally recognized in many jurisdictions (e.g. ESIGN/UETA in
the US, eIDAS "simple electronic signatures" in the EU), but requirements vary. PaperSign
is provided as-is, so check what applies to your use case.

## License

[MIT](LICENSE)
