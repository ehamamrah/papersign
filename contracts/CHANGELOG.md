# Contract Changelog

## 1.3.0 (2026-12-22)
- Errors that used to bypass the envelope now follow it:
  - A non-numeric id in a path is a 404 `not_found` (was 400 in plain text).
  - An unsupported method is a 405 with the new code `method_not_allowed` (was an empty body).
  - A query string that can't be parsed is a 422 `validation_failed` (was 400 in plain text).
- `updated_at` also changes when a signature with sequential signing doesn't complete the document,
  as it already did with parallel signing.

## 1.2.0 (2026-12-20)
- Hardening from the performance/security review. No shape changes; new limits:
  - `PUT /documents/{id}/fields`: at most 500 fields (422 on `fields`).
  - `POST /documents/{id}/recipients/{recipient_id}/remind`: 3 per recipient per hour (429 `rate_limited`).
  - `POST /documents`: 60 uploads per user per hour (429 `rate_limited`).
  - `PATCH /users/{id}`: demoting the last administrator is refused (403).
  - Every API response defaults to `Cache-Control: no-store`.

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
