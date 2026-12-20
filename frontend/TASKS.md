# Frontend Tasks (Next.js)

Check items off as you go. Add new tasks under the right phase. Commit after each meaningful
step and push after each phase (see AGENT.md "Git").

## 1. Scaffold
- [ ] `create-next-app` (TS, App Router, `src/`, Tailwind, ESLint) in a temp dir, move into this folder; keep AGENT.md/PLAN.md/TASKS.md
- [ ] `output: "standalone"`, dev rewrite `/api/:path*` → `BACKEND_URL` (default `http://localhost:8000`)
- [ ] Theme tokens (brand color, radii, shadows) in Tailwind v4 `@theme`; Inter + handwriting font via `next/font`
- [ ] Deps: @tanstack/react-query, pdfjs-dist, signature_pad, lucide-react (+ optional Radix dialog/dropdown)
- [ ] UI kit: Button, Input, Select, Switch, Dialog, Sheet, Badge, Card, Skeleton, EmptyState, Toaster, ConfirmDialog, Spinner, DropdownMenu
- [ ] AppShell (desktop sidebar / mobile top bar + drawer), UserMenu

## 2. API & auth
- [ ] `lib/api/types.ts` mirroring every contract schema (v1.1.2)
- [ ] `lib/api/client.ts` (envelope unwrap, ApiError, bearer, 401 handling, arrayBuffer/blob helpers, multipart upload with progress via XHR)
- [ ] AuthProvider + guards (setup redirect, auth required, admin only)
- [ ] Setup, Login, Profile pages
- [ ] Optional dev-only mock API

## 3. Dashboard & upload
- [ ] Dashboard: status tabs with `meta.counts`, debounced search, admin scope toggle, pagination, empty state
- [ ] Document row: title, recipients + statuses, status badge, relative time, quick actions
- [ ] Upload: drag & drop + picker, PDF-only, 20 MB check, progress, redirect to editor

## 4. PDF
- [ ] `lib/pdf.ts` (client-only dynamic import, worker)
- [ ] `PdfPage` (HiDPI canvas, overlay children, size reporting, lazy render)
- [ ] `PdfDocument` (all pages, zoom, page labels)

## 5. Editor
- [ ] Layout: palette + recipients | pages | properties (responsive)
- [ ] Recipients panel (API CRUD, colors, signing order, sequential toggle, active recipient)
- [ ] Drag from palette → drop (pointer events, touch)
- [ ] FieldBox: move, resize, select, delete, duplicate, arrow-key nudge, clamp
- [ ] Properties panel (type, recipient, required, label)
- [ ] Save (`PUT /fields`) + CR-002 error mapping, dirty guards, Cmd/Ctrl+S
- [ ] Inline title edit (PATCH)
- [ ] SendDialog: message, sequential toggle, summary, `not_ready` details, success → detail page

## 6. Document detail
- [ ] Header + actions: Download signed, Void, Delete, Edit (by status)
- [ ] Recipients with status timeline, copy signing link, remind
- [ ] Read-only preview with submitted values/signature images
- [ ] Audit trail
- [ ] Light polling while `sent` or completed without signed file

## 7. Signing (public, mobile-first)
- [ ] States: loading, cannot sign (each reason), signing, done, declined
- [ ] Fit-to-width pages, re-render on resize
- [ ] Field overlays per type; phones: small text/date fields open a bottom sheet (≥ 16px inputs)
- [ ] SignatureSheet: Draw + Type tabs, adopt & reuse
- [ ] Progress header + Next navigation + highlight
- [ ] Consent + Finish, CR-002 error mapping to fields
- [ ] Decline with reason
- [ ] Done screen + signed PDF download when available
- [ ] Verify at 360px: no horizontal scroll, ≥ 44px targets

## 8. Team
- [ ] List, add (role, welcome email), edit, delete with confirm; admin only

## 9. Polish
- [ ] Toasts on mutations, friendly errors from `error.message`
- [ ] Skeletons, empty states, not-found page
- [ ] Logo SVG, favicon, page metadata/titles
- [ ] Responsive pass 360 / 768 / 1280 (screenshots with headless Chrome via npx one-offs, viewed with the Read tool)

## 10. Ship
- [ ] `Dockerfile` (standalone output, non-root, port 3000), `.dockerignore`
- [ ] `npm run build` passes with zero type/lint errors; `docker build -t papersign-frontend ./frontend` succeeds
- [ ] `README.md`
- [ ] Re-read `../contracts/CHANGE_REQUESTS.md`; acknowledge backend entries
