# Contract Changelog

## 1.1.2 (2026-12-20)
- Stack change: backend is now Rust (Axum), frontend Next.js. Deployment adds an nginx `proxy`
  container routing `/api` → backend:8000 and `/` → frontend:3000. No API shape changes.

## 1.1.1 (2026-12-20)
- CR-001 (backend, approved by the orchestrator): field geometry on pages with `/Rotate` is relative
  to the page as displayed (pdf.js `page.getViewport({ scale })`, no rotation override).
  Clarification in README "Field geometry"; no shape change.

## 1.1.0 (2026-12-20)
- CR-002 (backend): documented the `error.details` key format for per-field validation errors
  on `PUT /documents/{id}/fields` and `POST /sign/{token}/complete`. Documentation only.

## 1.0.0 (2026-12-20)
- Initial contract: setup, auth, profile, users, documents, recipients, fields,
  public signing, audit events.
