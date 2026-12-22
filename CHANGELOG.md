# Changelog

All notable changes to PaperSign are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). API contract changes are tracked separately in
[`contracts/CHANGELOG.md`](contracts/CHANGELOG.md).

## [Unreleased]

## [0.1.1] - 2026-12-22

Internal restructuring and bug fixes. The database schema is unchanged, and jobs queued by 0.1.0
still run after the upgrade.

### Changed
- The backend is now a modular monolith with module boundaries checked in CI. Log targets follow
  the new module paths, so update any `RUST_LOG` filter that names an internal module.
- The frontend is organised into feature modules with one-way dependencies, enforced by ESLint.
- The proxy image is based on nginx 1.31, and Tailwind CSS is updated to 4.3.5.

### Fixed
- Editor: pressing Escape while renaming a document cancels the change instead of saving it.
- Editor and document page: a failed background refresh no longer replaces the document with
  "Document not found".
- Editor: the Send button has an accessible name on small screens.
- The browser tab shows the document's name after an upload.
- Signing out goes to a plain `/login`, and an expired session now shows its notice there.
- With sequential signing, each signature updates the document's "last updated" time, so the
  activity list refreshes.
- API: a non-numeric id returns a JSON 404, an unsupported method a JSON 405 and an unreadable query
  string a JSON 422, instead of plain text or an empty body.

## [0.1.0] - 2026-12-20

First public release.

### Added
- Visual drag-and-drop field editor: signature, initials, date, text, name, email and checkbox fields.
- Multiple recipients with parallel or sequential signing order.
- Mobile-first public signing page with drawn or typed signatures, plus decline with a reason.
- Email invitations, reminders, cancellation, decline and completion notices over SMTP.
- Audit trail (views, signatures, IPs, user agents) and an audit certificate appended to the signed PDF.
- SHA-256 fingerprints of the original and signed files.
- Team accounts with admin and member roles.
- One-command deployment with Docker Compose: PostgreSQL, Rust backend, Next.js frontend and nginx proxy.

### Security
- Argon2id password hashing, digest-only storage of session and signing tokens.
- Rate limits on login, setup, signing, reminders and uploads.
- Strict Content-Security-Policy and security headers, no-referrer signing pages, hardened containers.

### Performance
- Batched writes and no N+1 queries, trigram-indexed search, PDF streaming, concurrent background jobs.

[Unreleased]: https://github.com/ehamamrah/papersign/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/ehamamrah/papersign/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/ehamamrah/papersign/releases/tag/v0.1.0
