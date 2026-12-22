# Frontend Tasks (Next.js)

Check items off as you go. Add new tasks under the right phase. Commit after each meaningful
step and push after each phase (see AGENT.md "Git").

## 1. Scaffold
- [x] `create-next-app` (TS, App Router, `src/`, Tailwind, ESLint) in a temp dir, move into this folder; keep AGENT.md/PLAN.md/TASKS.md
- [x] `output: "standalone"`, dev rewrite `/api/:path*` → `BACKEND_URL` (default `http://localhost:8000`)
- [x] Theme tokens (brand color, radii, shadows) in Tailwind v4 `@theme`; Inter + handwriting font via `next/font`
- [x] Deps: @tanstack/react-query, pdfjs-dist, signature_pad, lucide-react (+ optional Radix dialog/dropdown)
- [x] UI kit: Button, Input, Select, Switch, Dialog, Sheet, Badge, Card, Skeleton, EmptyState, Toaster, ConfirmDialog, Spinner, DropdownMenu
- [x] AppShell (desktop sidebar / mobile top bar + drawer), UserMenu

## 2. API & auth
- [x] API types mirroring every contract schema (v1.1.2); now in each module's `types.ts`
- [x] `shared/api` client (envelope unwrap, ApiError, bearer, 401 handling, arrayBuffer/blob helpers, multipart upload with progress via XHR)
- [x] AuthProvider + guards (setup redirect, auth required, admin only)
- [x] Setup, Login, Profile pages
- [x] Optional dev-only mock API

## 3. Dashboard & upload
- [x] Dashboard: status tabs with `meta.counts`, debounced search, admin scope toggle, pagination, empty state
- [x] Document row: title, recipients + statuses, status badge, relative time, quick actions
- [x] Upload: drag & drop + picker, PDF-only, 20 MB check, progress, redirect to editor

## 4. PDF
- [x] `shared/pdf/pdfjs.ts` (client-only dynamic import, worker)
- [x] `PdfPage` (HiDPI canvas, overlay children, size reporting, lazy render)
- [x] `PdfDocument` (all pages, zoom, page labels)

## 5. Editor
- [x] Layout: palette + recipients | pages | properties (responsive)
- [x] Recipients panel (API CRUD, colors, signing order, sequential toggle, active recipient)
- [x] Drag from palette → drop (pointer events, touch)
- [x] FieldBox: move, resize, select, delete, duplicate, arrow-key nudge, clamp
- [x] Properties panel (type, recipient, required, label)
- [x] Save (`PUT /fields`) + CR-002 error mapping, dirty guards, Cmd/Ctrl+S
- [x] Inline title edit (PATCH)
- [x] SendDialog: message, sequential toggle, summary, `not_ready` details, success → detail page

## 6. Document detail
- [x] Header + actions: Download signed, Void, Delete, Edit (by status)
- [x] Recipients with status timeline, copy signing link, remind
- [x] Read-only preview with submitted values/signature images
- [x] Audit trail
- [x] Light polling while `sent` or completed without signed file

## 7. Signing (public, mobile-first)
- [x] States: loading, cannot sign (each reason), signing, done, declined
- [x] Fit-to-width pages, re-render on resize
- [x] Field overlays per type; phones: small text/date fields open a bottom sheet (≥ 16px inputs)
- [x] SignatureSheet: Draw + Type tabs, adopt & reuse
- [x] Progress header + Next navigation + highlight
- [x] Consent + Finish, CR-002 error mapping to fields
- [x] Decline with reason
- [x] Done screen + signed PDF download when available
- [x] Verify at 360px: no horizontal scroll, ≥ 44px targets

## 8. Team
- [x] List, add (role, welcome email), edit, delete with confirm; admin only

## 9. Polish
- [x] Toasts on mutations, friendly errors from `error.message`
- [x] Skeletons, empty states, not-found page
- [x] Logo SVG, favicon, page metadata/titles
- [x] Responsive pass 360 / 768 / 1280 (screenshots with headless Chrome via npx one-offs, viewed with the Read tool)

## 10. Ship
- [x] `Dockerfile` (standalone output, non-root, port 3000), `.dockerignore`
- [x] `npm run build` passes with zero type/lint errors; `docker build -t papersign-frontend ./frontend` succeeds
- [x] `README.md`
- [x] Re-read `../contracts/CHANGE_REQUESTS.md`; acknowledge backend entries

## 11. Modular monolith
- [x] Move everything into `app`, `features`, `entities`, `shared` and `mocks`, each module with a public `index.ts`
- [x] Decouple the API client from the domains and the dev mock (injectable transport)
- [x] Query keys, cache updates and shared rules in the entities
- [x] Split the large views (dashboard, upload, detail, editor, signing, team, profile) and the mock backend
- [x] ESLint module boundaries, each rule checked against a planted violation
- [x] Compare DOM, screenshots and API requests with the previous version
