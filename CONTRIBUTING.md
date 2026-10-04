# Contributing

Solo-developer workflow.

- Kanban board, WIP limit = 1: finish one card before starting the next.
- Small, finished increments.
- Conventional Commits: `feat`, `fix`, `chore`, `docs`, `test`, `refactor`.
- `main` always builds.
- No secrets in commits. Only `.env.example` is committed.
- No pricing or Ledger arithmetic in the client.
- Business rules live in the backend repo's `docs/knowledge_base.md` and `docs/SRS.md`. Change them there first.
