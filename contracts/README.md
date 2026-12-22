# PaperSign Contracts

The backend (`/backend`, Rust/Axum) and the frontend (`/frontend`, Next.js) are built by
separate agents. They never read or edit each other's code. **Everything they
agree on lives in this folder.**

| File | Purpose |
|------|---------|
| `openapi.yaml` | The HTTP API: the single source of truth for paths, payloads, status codes |
| `README.md` | Conventions that OpenAPI can't express well (this file) |
| `CHANGE_REQUESTS.md` | How one side asks the other for a contract change |
| `CHANGELOG.md` | Every accepted change, with version bump |

## Conventions

### Transport
- Base path `/api`. In production the `proxy` container (nginx) routes `/api/*` to the
  backend (`backend:8000`) and everything else to Next.js (`frontend:3000`), so browser
  calls are **same-origin** and the frontend uses relative `/api/...` URLs.
- In development Next.js rewrites `/api/:path*` → `http://localhost:8000/api/:path*`.
- Uploads up to 20 MB must pass through every hop (proxy `client_max_body_size 25m`).
- JSON keys are `snake_case`. Timestamps are ISO-8601 UTC strings
  (`2026-12-20T10:00:00Z`). IDs are integers.

### Envelope
- Success: `{ "data": ... }`. Lists add `"meta"`.
- Error: `{ "error": { "code", "message", "details"? } }`.

| HTTP | `error.code` | When |
|------|--------------|------|
| 401 | `unauthorized` | Missing/invalid/expired token, bad login |
| 403 | `forbidden` | Authenticated but not allowed (non-admin on /users, setup already done) |
| 404 | `not_found` | Unknown resource, or a resource the user may not see (never leak existence) |
| 405 | `method_not_allowed` | The path exists but not with this HTTP method |
| 409 | `invalid_state` | Action not allowed in the current status (editing a sent doc, signing twice…) |
| 422 | `validation_failed` | Bad input; `details` maps attribute → messages |
| 422 | `not_ready` | `/send` preconditions failed; `details` explains |
| 429 | `rate_limited` | Too many requests (login, public signing endpoints) |
| 500 | `server_error` | Anything unexpected |

### Auth
- `POST /api/auth/login` or `POST /api/setup` → `{ data: { token, user } }`.
- Send `Authorization: Bearer <token>` on every authenticated call, **including
  the binary PDF endpoints** (the frontend fetches them as ArrayBuffer/Blob).
- Tokens are valid for 30 days, revoked by `DELETE /api/auth/logout`.
- Roles: `admin` (manages users, sees all documents with `scope=all`) and
  `member` (only their own documents).

### Field geometry (important!)
All field positions are **normalized to the page**, origin top-left:

```
(0,0) ───────────── x ──────────▶ (1,0)
  │   ┌─────────┐
  y   │  field  │  height
  │   └─────────┘
  ▼      width
(0,1)
```

- `x`, `y`: top-left corner of the field as a fraction of page width/height.
- `width`, `height`: fraction of page width/height. Constraint `x + width ≤ 1`, `y + height ≤ 1`.
- `page`: **1-based**.
- The page box is the PDF page's **CropBox as rendered by pdf.js at rotation 0**.
  The backend must map with the same box when stamping (y-axis flips: PDF origin is bottom-left).
- Pages with a `/Rotate` entry: positions are relative to the page **as displayed** (rotation
  applied), i.e. pdf.js `page.getViewport({ scale })` without a `rotation` override (CR-001).

### Field values (signing)
| field_type | value sent by signer | stamped into PDF as |
|------------|----------------------|---------------------|
| `signature` | PNG data URL (transparent background) | image fit inside the box, aspect kept |
| `initials`  | PNG data URL | image fit inside the box |
| `date`      | `YYYY-MM-DD` | text, formatted as typed |
| `text`      | string ≤ 1000 chars | text, auto-shrunk to fit |
| `name`      | string | text |
| `email`     | string | text |
| `checkbox`  | `"true"` / `"false"` | ✓ mark when true |

The frontend pre-fills `name`/`email` with the recipient's data and `date` with today
(the signer can change them).

### Status machines
```
Document:   draft ──send──▶ sent ──all signed──▶ completed
                              ├──any decline──▶ declined
                              └──void────────▶ voided

Recipient:  pending ──email──▶ sent ──open link──▶ viewed ──submit──▶ signed
                                  └───────────────────┴──decline──▶ declined
```
With `sequential_signing=true`, recipients with the lowest unsigned `signing_order`
are `sent`; the others stay `pending` until the earlier group has fully signed.

### Signing links
`{APP_URL}/sign/{token}`: the frontend owns the `/sign/:token` route; the backend
generates the token (≥ 32 bytes, URL-safe) and builds links from the `APP_URL` env var.

## Change-request protocol

1. The contract is **frozen at v1.0.0** when both agents start. Build against it as written.
2. If you are blocked by the contract, or find a gap or mistake:
   - Append an entry to `CHANGE_REQUESTS.md` using the template there. Status: `proposed`.
   - **Do not** edit `openapi.yaml` yourself unless the change is **additive and non-breaking**
     (a new optional field or a new endpoint). Then you may implement it, update
     `openapi.yaml`, bump the minor version, mark the request `accepted`, and log it in `CHANGELOG.md`.
   - Breaking changes (renaming/removing/retyping, changing semantics) stay `proposed`
     for the orchestrator to approve.
3. Before finishing a task, re-read `CHANGE_REQUESTS.md` and `CHANGELOG.md` for anything
   the other side added that affects you, and acknowledge it in the entry (`ack: backend|frontend`).
4. Never work around the contract silently (e.g. the frontend inventing a field the backend doesn't send).
