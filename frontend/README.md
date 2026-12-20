# PaperSign frontend

The Next.js web app for PaperSign: dashboard, PDF upload, drag-and-drop field editor, document
tracking, team admin, and the public, mobile-first signing page. It talks to the Rust backend
only through the HTTP API in [`../contracts/openapi.yaml`](../contracts/openapi.yaml).

**Stack:** Next.js 16 (App Router, Cache Components, Turbopack) · React 19 · TypeScript (strict) ·
Tailwind CSS 4 · TanStack Query · pdf.js · signature_pad · Radix primitives · lucide icons.

## Run it locally

Requirements: Node 24+ and npm.

```bash
cd frontend
npm install

# Against a backend on http://localhost:8000 (the default)
npm run dev                       # http://localhost:3000

# Against a backend somewhere else
BACKEND_URL=http://192.168.1.20:8000 npm run dev

# Without any backend: dev-only in-memory mock with seeded data
NEXT_PUBLIC_MOCK_API=true npm run dev
```

In development `next.config.ts` rewrites `/api/*` to `BACKEND_URL`, so the browser only ever calls
same-origin `/api/...` URLs. In production the nginx `proxy` container routes `/api/*` to the
backend before requests reach Next.js.

### Mock mode

`NEXT_PUBLIC_MOCK_API=true` (with `npm run dev` only) serves the whole API from memory and persists
it in `localStorage` (`papersign.mock.v2`; clear it to reseed). Sign in as `admin@example.com` /
`password` (admin) or `morgan@example.com` / `password` (member). Demo signing links:
`/sign/demo` (awaiting your signature) and `/sign/demo-done` (completed). The mock is compiled out of
production builds.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with HMR |
| `npm run build` | ESLint (zero warnings) + type-check + production build (`.next/standalone`) |
| `npm start` | Serve the production build with `next start` |
| `npm run lint` | ESLint only |
| `npm run typecheck` | `tsc --noEmit` |

## Security and data integrity

- **Security headers** (`next.config.ts`): a Content-Security-Policy in production builds
  (same-origin scripts, connections and workers; no framing; no plugins), `X-Frame-Options: DENY`,
  `Permissions-Policy` (no camera, microphone or geolocation) and `nosniff`. `/sign/*` is served
  with `Referrer-Policy: no-referrer` so the signing token in the URL is never sent to another site.
- **Session token** is a bearer token in `localStorage`. The CSP is what keeps an XSS bug from
  reading it. See "Known limitations" in the root README.
- **Field saves are serialized.** Only one `PUT /fields` runs at a time. If you edit a field while
  a save is in flight, your edit is kept and the editor stays "unsaved". Before this change the
  server's response overwrote it silently.
- **Redirects** after login only accept same-origin relative paths (`safeNext`).

## Docker

```bash
docker build -t papersign-frontend ./frontend
docker run --rm -p 3000:3000 papersign-frontend
```

A multi-stage build (deps → build → `node:24-alpine` runner) running `node server.js` from
the standalone output as a non-root user on port 3000. In the full stack it is started by
`docker compose` from the repository root, behind the `proxy` service.

## Layout

```
src/
  app/
    (auth)/login, (auth)/setup      sign-in and first-admin setup
    (app)/                          authenticated app (AppShell + client auth guard)
      page.tsx                      documents dashboard
      documents/new                 upload
      documents/[id]                detail: status, preview with values, recipients, audit trail
      documents/[id]/edit           full-screen field editor
      team, profile
    sign/[token]                    public signing page (no shell, no auth)
  components/
    ui/        buttons, inputs, dialog/bottom sheet, menus, toasts, confirm dialog…
    layout/    app shell, user menu, auth guards
    pdf/       pdf.js hooks, lazy HiDPI page, stacked pages with overlay slots
    editor/    reducer, field box (move/resize), palette, recipients, properties, send dialog
    documents/ status badges, rows, recipient timeline, audit trail, read-only field values
    signing/   sign field overlay, signature sheet (draw/type), field sheet, outcome screens
  lib/
    api/       typed client (envelope unwrap, ApiError, bearer, upload progress), contract types, mock
    auth.tsx   session context (token in localStorage)
    geometry.ts, colors.ts, signature.ts, pdf.ts, format.ts
```

## Notes

- **Field geometry** is normalized to the page as pdf.js displays it (`page.getViewport({ scale })`,
  never a rotation override; contract CR-001). The editor, detail preview and signing view all position
  fields with percentages of the rendered page, so zooming never changes stored coordinates.
- **Validation errors**: `fields[<index>].<attr>` keys from `PUT /fields` are mapped back to the
  offending field in the editor, and `fields.<id>` / `consent` keys from `/sign/complete` are highlighted
  on the signing page (contract CR-002).
- **Signing on phones**: pages fit the screen width, every field has a 44px touch target, text and date
  fields open a bottom sheet with 17px inputs (no iOS zoom), and signatures are adopted once and reused.
