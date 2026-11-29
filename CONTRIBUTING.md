# Contributing

Solo-developer workflow.

- Kanban board, WIP limit = 1: finish one card before starting the next.
- Small, finished increments.
- Conventional Commits: `feat`, `fix`, `chore`, `docs`, `test`, `refactor`.
- `main` always builds.
- Required checks for a PR to `main`: `frontend-ci / build-and-test` and `frontend-ci / dependency-audit / audit` (lint, tests, build, dist check, web image smoke test, `npm audit`). Run them locally first (see "CI/CD" in the README). Playwright (`e2e`) is manual.
- No secrets in commits. Only `.env.example` is committed.
- No pricing or Ledger arithmetic in the client.
- Business rules live in the backend repo's `docs/knowledge_base.md` and `docs/SRS.md`. Change them there first.
