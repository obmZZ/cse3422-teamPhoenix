# Contributing to Qonnect — Team Phoenix

CSE 3422 Software Engineering Laboratory · UIU

## Team and roles

| Member | GitHub | Role | Branch |
|---|---|---|---|
| Osama Bin Mansur | [@obmZZ](https://github.com/obmZZ) | Team lead / Scrum master | `osama-lead` |
| Md. Saimon Islam | [@Saimon-BsCse](https://github.com/Saimon-BsCse) | Backend lead | `saimon-backend` |
| Khaled Mahmud Shihab | [@5414a6](https://github.com/5414a6) | Frontend lead | `shihab-frontend` |

Roles say who leads an area, not who does all of it. Everyone writes code. Ownership of paths is encoded in [`.github/CODEOWNERS`](.github/CODEOWNERS).

## Branching workflow

1. `main` is the course starter and release branch. **Do not push directly to `main`.**
2. Each role branch is based on `main` + a shared tooling commit (`28c4138`) and contains **only that role's work**, so the branch history is a clear record of individual contribution:
   - `osama-lead`: the course starter from `main` (README, team contract, specification, ADRs, reports), CODEOWNERS, PR/CI workflow, CONTRIBUTING, setup docs, project decisions and roadmap. The starter files are kept only on this branch, not on the backend/frontend branches.
   - `saimon-backend`: `apps/api/`, `scripts/`, `packages/shared/`, backend docs and tests.
   - `shihab-frontend`: `apps/web/`, `packages/shared/`, design system, UI docs and screenshots.
   - `packages/shared/` appears on both engineering branches because both apps import it; both engineers review changes to it.
   - Because the branches are role-scoped, no single role branch has the full app. Merge all three into `main` through reviewed PRs to run the complete product.
3. Work on your own role branch, or a topic branch cut from it:
   ```powershell
   git switch main
   git pull --ff-only
   git switch -c backend/short-name   # or frontend/..., lead/...
   ```
3. Commit small, described changes (`feat(api): ...`, `feat(web): ...`, `fix: ...`, `docs: ...`).
4. Push and open a pull request into `main`:
   ```powershell
   git push -u origin <your-branch>
   ```
5. Follow the team contract's Definition of Done: acceptance criteria pass, tests pass, another member reviews and approves, documentation updated, Jira issue moved to Done with the PR linked.
6. The team lead merges approved PRs and deletes merged branches.

## Area ownership

- **Backend (Saimon):** `apps/api/`, `scripts/`, `docs/API.md`, `docs/DATABASE.md`, `docs/SECURITY.md`.
- **Frontend (Shihab):** `apps/web/`, `docs/DESIGN_SYSTEM.md`, `docs/UI_UX_*.md`, `docs/screenshots/`.
- **Shared contract (`packages/shared/`):** Zod schemas and DTOs used by both apps — changes need a review from both backend and frontend leads.
- **Repo-wide (Osama):** `main`, `.github/`, `README.md`, `CONTRIBUTING.md`, `reports/`, root configuration, releases.

## Run and verify locally

On Windows PowerShell, use `npm.cmd` (PowerShell's execution policy blocks `npm.ps1`), or run `Set-ExecutionPolicy -Scope Process Bypass` first.

```powershell
npm.cmd ci             # install dependencies
cp .env.example .env
npm.cmd run seed       # create embedded PGlite data and demo illustrations
npm.cmd run dev        # API on :4000, web on :5173 (full app on main)
npm.cmd run check      # typecheck + lint + tests + production build
```

On a role-scoped branch, run just your workspace:

```powershell
npm.cmd run test -w @qonnect/api      # Saimon
npm.cmd run dev -w @qonnect/api       # Saimon
npm.cmd run typecheck -w @qonnect/web # Shihab
npm.cmd run dev -w @qonnect/web       # Shihab
```

`README.QONNECT.md` has the full setup guide, demo accounts, environment variables, and deployment notes. Never commit `.env`, `data/`, `uploads/`, or `*.log`.

## AI use

Disclose AI assistance in the pull request (tool and purpose) and in the README's "AI use" section. Every member must be able to explain every line they submit. Never paste secrets, keys, or personal data into an AI tool.
