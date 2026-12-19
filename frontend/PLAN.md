# Frontend Plan

## Structure

```
src/
  main.ts, App.vue, router.ts
  api/
    client.ts        fetch wrapper: base /api, bearer token, JSON/multipart, ApiError(code,message,details), 401 → logout
    types.ts         TS mirror of contracts/openapi.yaml schemas
    auth.ts users.ts documents.ts signing.ts
  stores/
    auth.ts          token (localStorage), user, login/logout/setup/fetchMe
    toasts.ts
  lib/
    pdf.ts           pdfjs loader (worker), load from ArrayBuffer, render page to canvas at DPR
    geometry.ts      px ↔ normalized conversions, clamp
    colors.ts        recipient color palette
    signature.ts     typed-signature → PNG, trim transparent canvas
  components/
    ui/              Button, Input, Modal, BottomSheet, Badge, Card, Dropdown, Toasts, ConfirmDialog, Spinner, EmptyState
    layout/          AppShell (sidebar on desktop, top bar + drawer on mobile)
    pdf/             PdfPage.vue (canvas + overlay slot, reports rendered size), PdfViewer.vue (all pages, lazy render via IntersectionObserver)
    editor/          FieldPalette, FieldBox (drag/resize), RecipientsPanel, FieldProperties, SendDialog
    signing/         SignField, SignatureModal (draw/type), ProgressHeader
    documents/       StatusBadge, DocumentRow, RecipientTimeline, AuditTrail
  views/
    SetupView, LoginView
    DashboardView           list + status tabs with counts + search + pagination
    UploadView              drag & drop PDF, title
    EditorView              the editor
    DocumentView            details, recipients status, copy link, remind, void, download, audit trail, read-only preview with values
    TeamView (admin), ProfileView
    SignView                public signing (no AppShell)
    NotFoundView
```

## Routing & guards
- `/setup`: only when `GET /setup` says needs_setup; app redirects there on boot if so.
- `/login`, then authenticated area under AppShell: `/`, `/documents/new`,
  `/documents/:id/edit` (draft only, else redirect to detail), `/documents/:id`, `/team` (admin), `/profile`.
- `/sign/:token`: public, no auth, standalone layout.

## Editor mechanics
- Render each page in a relatively-positioned wrapper sized to the canvas CSS size.
- Field state in a local reactive array (`EditorField` = FieldInput + `localId`), positions normalized.
- Palette drag uses pointer events (works on touch too): ghost follows pointer, drop on page →
  compute normalized x/y from the page wrapper's `getBoundingClientRect()`.
- Default sizes (normalized of page width, height derived from aspect): signature 0.25×0.06, initials 0.1×0.05,
  date/text/name/email 0.2×0.035, checkbox 0.03 square (adjust for page aspect).
- Move: pointerdown on box → track delta in px → convert to normalized → clamp.
- Resize: bottom-right handle; enforce min size.
- Dirty flag + `beforeunload` + router guard. Save = `PUT /fields`, then replace local state with response ids.
- Recipients panel: add/edit/remove via API immediately (draft only); active recipient selects
  which recipient newly dropped fields belong to.
- Send dialog: message, sequential toggle (PATCH document), then `POST /send`; show `not_ready` details nicely.

## Signing mechanics
- Fetch session; if `can_sign=false` show a friendly state per `reason`.
- Fetch `/sign/:token/file` as ArrayBuffer → pdf.js. Fit-to-width rendering, re-render on resize (debounced).
- Field overlays positioned by percentages so they scale for free.
- Local values map; prefill name/email/date. Required-progress counter. Next button scroll + pulse highlight.
- Signature: one adopted signature + one adopted initials reused on tap (with "change" option).
- Submit: consent required → `POST /complete` → done screen. If document completed, poll session a few times
  for `has_signed_file` and show download button.

## Phases
1. Scaffold Vite + Vue + TS + Tailwind v4 + router + Pinia; base UI kit + AppShell.
2. API client + types + auth store; setup/login/profile.
3. Dashboard + upload.
4. PDF viewer.
5. Editor (palette, drag/move/resize, recipients, properties, save, send).
6. Document detail page (status, links, remind, void, download, audit).
7. Public signing experience (mobile-first).
8. Team admin.
9. Polish: empty states, loading, errors, responsive pass at 360/768/1280, favicon/branding.
10. Dockerfile + nginx template + README; `npm run build` clean with type-check.
