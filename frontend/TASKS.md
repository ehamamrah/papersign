# Frontend Tasks

Check items off as you go. Add new tasks under the right phase.

## 1. Scaffold
- [ ] Vite + Vue 3 + TS project in this folder (scaffold in a temp dir and move files in; keep AGENT.md/PLAN.md/TASKS.md)
- [ ] Tailwind v4 via `@tailwindcss/vite`, theme tokens (brand color, font: Inter + a cursive font for typed signatures, self-hosted or via @fontsource)
- [ ] vue-router, Pinia, lucide icons, pdfjs-dist, signature_pad
- [ ] Vite dev proxy `/api` → `http://localhost:3000`
- [ ] UI kit: Button, Input, Select, Toggle, Modal, BottomSheet, Badge, Card, Spinner, Skeleton, EmptyState, Toasts, ConfirmDialog
- [ ] AppShell (desktop sidebar / mobile top bar + drawer), user menu

## 2. API & auth
- [ ] `api/types.ts` mirroring every contract schema
- [ ] `api/client.ts` (envelope unwrap, ApiError, bearer, 401 handling, blob/arraybuffer helpers)
- [ ] Auth store + route guards (setup redirect, auth required, admin only)
- [ ] SetupView, LoginView, ProfileView

## 3. Dashboard & upload
- [ ] DashboardView: status tabs with `meta.counts`, search (debounced), scope toggle for admins, pagination, empty state
- [ ] Row: title, recipients avatars + statuses, status badge, updated time, quick actions (edit/view/download)
- [ ] UploadView: drag & drop + file picker, PDF-only, size check (20 MB), progress, redirect to editor

## 4. PDF viewer
- [ ] `lib/pdf.ts` with worker setup
- [ ] `PdfPage.vue` (HiDPI canvas, emits rendered size, overlay slot), lazy rendering
- [ ] `PdfViewer.vue` (all pages, zoom, page gaps, page numbers)

## 5. Editor
- [ ] Layout: left palette + recipients, center pages, right properties (collapsible on small screens)
- [ ] Recipients panel: add/edit/remove (API), colors, signing order, active recipient
- [ ] Drag from palette → drop on page (pointer events, touch support)
- [ ] FieldBox: move, resize, select, delete (Del/Backspace), duplicate, clamp in page
- [ ] Properties: type, recipient, required, label
- [ ] Save (`PUT /fields`), dirty guard (router + beforeunload), keyboard shortcut Cmd/Ctrl+S
- [ ] Document title inline edit (PATCH)
- [ ] SendDialog: message, sequential toggle, recipient summary, show `not_ready` details, success → detail page

## 6. Document detail
- [ ] Header with status, actions: Download signed (when `has_signed_file`), Void (sent), Delete (draft/voided/declined), Edit (draft)
- [ ] Recipients list with status timeline, copy signing link, remind
- [ ] Read-only PDF preview with filled values / signature images overlaid
- [ ] Audit trail list
- [ ] Light polling while status=sent or completed without signed file

## 7. Signing (public, mobile-first)
- [ ] SignView states: loading, can't sign (per reason), signing, done, declined
- [ ] Fit-to-width pages, re-render on resize
- [ ] Field overlays by type: signature/initials (tap → modal), date (native input), text/name/email (input), checkbox
- [ ] SignatureModal: Draw (signature_pad, HiDPI, clear/undo) and Type (cursive → PNG) tabs; adopt & reuse
- [ ] Progress header + Next field navigation + highlight
- [ ] Consent checkbox + Finish (`POST /complete`), validation errors mapped to fields
- [ ] Decline with reason (`POST /decline`)
- [ ] Done screen + signed PDF download when available
- [ ] Verify at 360px width: no horizontal scroll, ≥ 44px targets

## 8. Team
- [ ] TeamView: list, add (with role + welcome email), edit, delete with confirm; hidden for members

## 9. Polish
- [ ] Toasts for all mutations, friendly error messages from `error.message`
- [ ] Loading skeletons, empty states, 404 page
- [ ] Favicon + logo (simple SVG), page titles
- [ ] Responsive pass 360 / 768 / 1280

## 10. Ship
- [ ] `Dockerfile` (node build → nginx:alpine), `nginx/default.conf.template` with `BACKEND_URL`
- [ ] `.dockerignore`
- [ ] `npm run build` (with `vue-tsc --noEmit`) passes with zero errors
- [ ] `README.md` for the frontend
- [ ] Re-read `../contracts/CHANGE_REQUESTS.md`; ack/implement backend requests
