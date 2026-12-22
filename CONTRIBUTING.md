# Contributing to PaperSign

Thanks for your interest in PaperSign! Bug reports, ideas, docs fixes and code are all welcome.

## Ways to help

- **Star the repo.** It helps other people find the project.
- **Report bugs** with the [bug template](https://github.com/ehamamrah/papersign/issues/new/choose).
- **Suggest features** or ask questions in [Discussions](https://github.com/ehamamrah/papersign/discussions).
- **Pick an issue** labelled [`good first issue`](https://github.com/ehamamrah/papersign/labels/good%20first%20issue)
  or [`help wanted`](https://github.com/ehamamrah/papersign/labels/help%20wanted).
- **Improve the docs.** If something confused you, it will confuse the next person too.

## Development setup

You need Rust 1.100+, Node 24+ and Docker (for Postgres and a mail catcher). The full
walkthrough is in the [README](README.md#local-development). Short version:

```bash
docker run -d --name papersign-dev-db -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17-alpine
docker run -d --name papersign-dev-mail -p 1025:1025 -p 8025:8025 axllent/mailpit

cd backend && DATABASE_URL=postgres://postgres:postgres@localhost:5433/postgres \
  SECRET_KEY=$(openssl rand -hex 64) APP_URL=http://localhost:3000 STORAGE_DIR=./data \
  SMTP_HOST=localhost SMTP_PORT=1025 cargo run

cd frontend && npm install && npm run dev      # http://localhost:3000
```

Frontend-only work doesn't need the backend: `NEXT_PUBLIC_MOCK_API=true npm run dev`.

## Project layout

- `backend/`: Rust (Axum, SQLx), a modular monolith: each module in `src/modules/` owns its
  tables and exposes a small public API. See [backend/README.md](backend/README.md).
- `frontend/`: Next.js, React, Tailwind, in feature modules (`app → features → entities → shared`,
  enforced by ESLint). See [frontend/README.md](frontend/README.md).
- `contracts/openapi.yaml`: **the** API between the two. If your change alters a request or
  response, update the contract and add an entry to `contracts/CHANGELOG.md` in the same PR.
- `proxy/`: nginx edge proxy.

## Pull requests

1. Fork, then branch from `main` (`fix/…`, `feat/…`, `docs/…`).
2. Keep PRs focused: one fix or feature each. Small PRs get reviewed faster.
3. Make sure checks pass locally:
   - backend: `cargo fmt && cargo clippy -- -D warnings && scripts/check-boundaries.sh`
   - frontend: `npm run lint && npm run typecheck`
4. Use [Conventional Commits](https://www.conventionalcommits.org/) messages, e.g.
   `fix(backend): reject empty signature images`, `feat(frontend): keyboard shortcut for zoom`.
5. Add a line to `CHANGELOG.md` under **Unreleased** for user-facing changes.
6. For UI changes, include a screenshot in the PR description.

For a bigger change (new field type, new auth method, storage backend…), please open an issue
or discussion first so we can agree on the approach before you invest the time.

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind and assume good intent.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).
