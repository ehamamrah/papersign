# Frontend Plan (Next.js)

## Structure

```
src/
  app/
    layout.tsx                 root: fonts, <Providers> (QueryClient, Auth, Toasts)
    (auth)/setup/page.tsx      first admin
    (auth)/login/page.tsx
    (app)/layout.tsx           AppShell + auth guard (client)
    (app)/page.tsx             dashboard (or (app)/documents/page.tsx with redirect from /)
    (app)/documents/new/page.tsx
    (app)/documents/[id]/page.tsx        detail
    (app)/documents/[id]/edit/page.tsx   editor (draft only, else redirect to detail)
    (app)/team/page.tsx        admin only
    (app)/profile/page.tsx
    sign/[token]/page.tsx      public signing, standalone layout
    not-found.tsx
  lib/
    api/client.ts              fetch wrapper: /api base, bearer, envelope unwrap, ApiError(code,message,details), 401 → logout
    api/types.ts               TS mirror of contracts/openapi.yaml
    api/{auth,users,documents,signing}.ts
    api/mock.ts                dev-only mock (NEXT_PUBLIC_MOCK_API)
    auth.tsx                   AuthProvider/useAuth (token in localStorage, me query, setup check)
    pdf.ts                     pdfjs loader + render helpers (client only)
    geometry.ts                px ↔ normalized, clamp, default sizes
    colors.ts                  recipient palette
    signature.ts               typed signature → PNG, trim canvas
  components/
    ui/          Button, Input, Select, Switch, Dialog, Sheet (bottom sheet), Badge, Card, Skeleton, EmptyState, Toaster, ConfirmDialog, Spinner, DropdownMenu
    layout/      AppShell (sidebar desktop / top bar + drawer mobile), UserMenu
    pdf/         PdfDocument (loads ArrayBuffer), PdfPage (HiDPI canvas + overlay children, reports size, lazy via IntersectionObserver)
    editor/      FieldPalette, FieldBox, RecipientsPanel, FieldProperties, SendDialog, EditorToolbar
    signing/     SignField, SignatureSheet, ProgressHeader, FieldSheet
    documents/   StatusBadge, DocumentRow, RecipientList, AuditTrail
```

## Routing & guards (client-side)
- On boot `GET /api/setup`; if `needs_setup` → `/setup`.
- `(app)` layout: no token → `/login?next=...`; `/team` requires admin.
- `/sign/[token]` needs no auth and never shows the AppShell.

## Editor mechanics
- Page wrapper is `relative`, sized to the canvas CSS size; fields absolutely positioned with
  percentages (`left: x*100%` etc.), so zoom just re-renders the canvas.
- Local state: `EditorField = FieldInput & { localId: string }` with a `useReducer`; dirty flag.
- Palette drag: pointer events + ghost element; drop → hit-test page wrappers via
  `getBoundingClientRect()`, compute normalized x/y (centered on pointer), clamp.
- Move/resize: pointer capture on the box/handle, deltas converted to normalized units, min size, clamp.
- Save: `PUT /fields`, replace local state with response (ids), map CR-002 errors to fields.
- Recipients: API calls immediately; active recipient decides the owner of dropped fields.
- Guards: `beforeunload` + intercept in-app navigation when dirty.

## Signing mechanics
- `GET /api/sign/:token`; `can_sign=false` → friendly state per `reason`.
- File as ArrayBuffer → pdf.js; fit-to-width; re-render on resize (debounced); overlays by percentage.
- Values map; prefill name/email/date (today); required progress; Next → scrollIntoView + pulse.
- Adopted signature/initials reused on tap with a "change" option.
- Submit → done screen; if completed, poll a few times until `has_signed_file`, then show download.

## Phases
1. Scaffold Next.js + TS + Tailwind v4 + ESLint; providers; UI kit; AppShell.
2. API client/types/auth; setup, login, profile.
3. Dashboard + upload.
4. PDF components.
5. Editor.
6. Document detail.
7. Signing experience.
8. Team admin.
9. Polish + responsive pass (360 / 768 / 1280) + branding (logo SVG, favicon, metadata).
10. Dockerfile (standalone) + README; `npm run build` clean.

## Deviations

- **Tailwind via `@tailwindcss/turbopack`** instead of `@tailwindcss/postcss`: that is what
  `create-next-app` for Next.js 16.5 generates (a Turbopack CSS loader, no PostCSS config). Same Tailwind v4.
- **Cache Components + Partial Prefetching on** (the 16.5 scaffold default). Every route is
  client-rendered behind Suspense boundaries. The auth-gated segments and the signing page export
  `instant = false`, because the gate deliberately withholds the page until the session (in localStorage)
  is known.
- **Single `(app)` route group.** The editor lives at `(app)/documents/[id]/edit`, and `AppShell`
  renders it full screen (no sidebar) instead of using a separate layout group.
- **`npm run build` runs ESLint first** (`eslint --max-warnings=0 && next build`), because Next 16 no
  longer lints during `next build`.
- **The pdf.js worker** is bundled as an asset via `new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url)`
  instead of being copied into `public/`.
- **Mock data** lives in `localStorage` (not sessionStorage), so signing links opened in a new tab see
  the same state during development.
- **Shared PDF component:** `PdfPages` (stacked pages with an overlay render-prop) replaces the planned
  `PdfDocument`. Zoom is owned by the editor toolbar.
