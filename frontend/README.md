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
`/sign/demo` (awaiting your signature) and `/sign/demo-done` (completed). The mock lives in
`src/mocks` and is left out of production builds.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with HMR |
| `npm run build` | ESLint (zero warnings) + type-check + production build (`.next/standalone`) |
| `npm start` | Serve the production build with `next start` |
| `npm run lint` | ESLint only, including the module boundaries |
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

## Architecture

The app is a modular monolith: one Next.js app made of modules with public entry points and a fixed
dependency direction.

```
app  →  features  →  entities  →  shared
```

| Layer | Holds | May import |
|---|---|---|
| `src/app` | Routes, layouts, providers. Pages only pick the feature to show. | everything below |
| `src/features/<name>` | One user-facing area: its screens, state and hooks | `entities`, `shared` |
| `src/entities/<name>` | A domain concept several features use: types, API calls, query keys and cache updates, rules, small UI | `shared` |
| `src/shared` | Code that knows nothing about documents, users or signing | other `shared` folders |
| `src/mocks` | Dev-only fake backend, one file per domain | public types of the layers above |

```
src/
  app/
    (auth)/login, (auth)/setup      sign-in and first-admin setup
    (app)/                          signed-in area: dashboard, documents/new, documents/[id],
                                    documents/[id]/edit, team, profile
    sign/[token]                    public signing page (no shell, no auth)
    providers.tsx                   query client, session, toasts, confirm dialog, dev mock
  features/
    auth/  app-shell/  dashboard/  document-upload/  document-detail/
    document-editor/  signing/  team/  profile/
  entities/
    document/   documents, recipients, fields and audit events
    user/       workspace members
    session/    who is signed in, route guards
  shared/
    api/        HTTP client, errors, token; knows no endpoint
    pdf/        pdf.js loader, lazy HiDPI page, stacked pages with overlay slots
    ui/         buttons, inputs, dialog/bottom sheet, menus, toasts, confirm dialog
    lib/        formatting, small hooks, class names
  mocks/
```

### Rules

1. Features never import each other. If two need the same thing, it moves to an entity (domain) or to
   `shared` (generic). `app` puts features on a page together.
2. Entities don't import each other. One exception: `entities/session` imports the `User` type.
3. From outside, import a feature or entity only through its `index.ts` (`@/entities/document`). Inside a
   module, use relative paths. `shared/api` also has an `index.ts`; other `shared` files are imported directly.
4. `pdfjs-dist` and `signature_pad` are loaded with `import()` so they stay out of the initial bundles.

`eslint.boundaries.mjs` enforces all four, so `npm run lint` and `npm run build` fail on a violation. A new
top-level folder in `src/` gets the strictest rules until it is given its own.

### Inside a module

```
features/document-editor/
  index.ts     public API: only what app/ needs
  model/       state, hooks and pure functions (no markup)
  ui/          components
```

A page-level component such as `editor-view.tsx` calls the hooks and passes plain props to the rest. Hooks
each have one job (`use-save-fields`, `use-unsaved-guard`). Rules without React, such as
`signing-form.ts` or `editor-state.ts`, are plain functions. Use only the folders a module needs. An endpoint
used by one feature stays there (`signing/api.ts`); one used by several belongs to an entity.

Change cached server data through the entity's cache hook (`useDocumentCache`, `useUserCache`) rather than
writing query keys by hand.

### Add a feature

1. Create `src/features/<name>/ui/<name>-view.tsx`, plus `model/` hooks when it has state or requests.
2. Export the view from `src/features/<name>/index.ts`. Keep the list short: whatever a server page imports
   from it lands in that route's bundle.
3. Add `src/app/(app)/<route>/page.tsx` that renders the view.
4. For a new endpoint, add its types and call next to the code that uses them, following
   `../contracts/openapi.yaml`, and a handler in `src/mocks/`.
5. Run `npm run lint && npm run typecheck`.

## Notes

- **Field geometry** is normalized to the page as pdf.js displays it (`page.getViewport({ scale })`,
  never a rotation override; contract CR-001). The editor, detail preview and signing view all position
  fields with percentages of the rendered page, so zooming never changes stored coordinates.
- **Validation errors**: `fields[<index>].<attr>` keys from `PUT /fields` are mapped back to the
  offending field in the editor, and `fields.<id>` / `consent` keys from `/sign/complete` are highlighted
  on the signing page (contract CR-002).
- **Signing on phones**: pages fit the screen width, every field has a 44px touch target, text and date
  fields open a bottom sheet with 17px inputs (no iOS zoom), and signatures are adopted once and reused.
