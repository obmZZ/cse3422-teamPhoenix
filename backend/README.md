# Backend

This repository uses a single app at the root, so the Express + TypeScript backend lives in [`apps/api/`](../apps/api/) and the shared Zod contracts in [`packages/shared/`](../packages/shared/).

- Migrations: `apps/api/migrations/`
- Seed and demo illustrations: `apps/api/src/db/`
- Integration tests: `apps/api/tests/` (run with `npm run test` or `npm run check` from the root)
- API documentation: [`docs/API.md`](../docs/API.md), [`docs/DATABASE.md`](../docs/DATABASE.md)

Owned by @Saimon-BsCse (see [CODEOWNERS](../.github/CODEOWNERS)).
