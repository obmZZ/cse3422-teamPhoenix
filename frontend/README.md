# Frontend

This repository uses a single app at the root, so the React 18 + TypeScript + Vite frontend lives in [`apps/web/`](../apps/web/), with shared types and Zod schemas in [`packages/shared/`](../packages/shared/).

- Run locally: `npm run dev` from the root, then open <http://localhost:5173>
- Production build: `npm run build -w @qonnect/web`
- Design and UI documentation: [`docs/DESIGN_SYSTEM.md`](../docs/DESIGN_SYSTEM.md), [`docs/UI_UX_AUDIT.md`](../docs/UI_UX_AUDIT.md)

Owned by @5414a6 (see [CODEOWNERS](../.github/CODEOWNERS)).
