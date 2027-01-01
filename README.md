# Qonnect

**Connect Knowledge. Share Answers.**

Qonnect brings previous examination questions, assignments, student solutions, corrections, and faculty-verified answers into one organized academic community for United International University (UIU) students.

| | |
|---|---|
| **Team** | Osama(@obmZZ), role Team Lead · Saimon(@Saimon-BsCse), role Backend Developer · Shihab(@5414a6), Frontend Developer |
| **Jira board** | https://teamphoenix1.atlassian.net/jira/software/projects/KAN/boards/2 |
| **Live app** | (http://localhost:5173/) |
| **Stack** | Frontend: React 18 + TypeScript + Vite + CSS Modules · Backend: Express 4 + TypeScript · Database: PostgreSQL 16 (or embedded PGlite locally) · External API: SMTP via Nodemailer with a durable encrypted email outbox |
| **Course** | UIU CSE 3422 Software Engineering Laboratory |

## Run it locally

Requirements: **Node.js 22 LTS+** and **npm 10+**. PostgreSQL 16 is optional for local development (the zero-setup start uses embedded PGlite).

From the repository root:

```bash
npm ci
cp .env.example .env
npm run seed        # applies migrations, seeds fictional demo data, generates demo illustrations
npm run dev         # starts API on http://localhost:4000 and web on http://localhost:5173
```

Open <http://localhost:5173>. All seeded demo accounts use the password `QonnectDemo!24` (e.g. `admin@uiu.ac.bd`, `nusrat@uiu.ac.bd`).

To run against local PostgreSQL instead, set `DATABASE_URL` in `.env` and run `npm run migrate` and `npm run seed` before `npm run dev`.

> Windows PowerShell: use `npm.cmd` in place of `npm` if `npm.ps1` is blocked by the execution policy (or run `Set-ExecutionPolicy -Scope Process Bypass`).

Full setup guide, demo accounts, environment variables, API overview, and deployment notes: [`README.QONNECT.md`](README.QONNECT.md).

## Run the tests

```bash
npm run check       # typecheck + ESLint + Vitest integration suites + production build
npm run test        # integration suites only
```

The test harness provisions a throwaway database, applies migrations, and seeds the demo community automatically; it never touches `data/pglite` or `uploads/`. Setting a non-empty shell `DATABASE_URL` runs the same suites against a disposable PostgreSQL database — this is what GitHub Actions does in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## Branches and individual contributions

| Branch | Owner | Scope |
|---|---|---|
| `main` | Team lead merges | Complete runnable app + course starter documents; CI `verify` runs on every push and PR |
| `osama-lead` | @obmZZ | Course starter docs, CODEOWNERS, process guides, setup docs, decisions and roadmap |
| `saimon-backend` | @Saimon-BsCse | `apps/api/`, `scripts/`, `packages/shared/`, backend docs and tests |
| `shihab-frontend` | @5414a6 | `apps/web/`, `packages/shared/`, design system, UI docs and screenshots |

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the branching workflow and [`CODEOWNERS`](.github/CODEOWNERS) for automatic reviewer assignment. New day-to-day work is done on topic branches off `main`, merged only through reviewed pull requests.

## Project documents

| Document | Where | Due |
|---|---|---|
| Team contract | [docs/team-contract.md](docs/team-contract.md) | Before Class 2 |
| Specification | [docs/specification.md](docs/specification.md) (course template); implemented MVP spec in [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) | Draft before Class 3, tag `spec-v1` by Class 4 |
| Proposal slides | `docs/proposal.pdf` | Before Class 4 |
| Design document and ADRs | [docs/design.md](docs/design.md), [docs/adr/](docs/adr/); implemented architecture in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DATABASE.md](docs/DATABASE.md) | Draft before Class 5, tag `design-v1` by Class 6 |
| Test evidence | [docs/test-evidence.md](docs/test-evidence.md), [docs/TEST_PLAN.md](docs/TEST_PLAN.md) | Class 6 onwards |
| API tests (Postman) | [api-tests/](api-tests/) | Class 7 onwards |
| Usability report | [docs/usability.md](docs/usability.md), [docs/UI_UX_AUDIT.md](docs/UI_UX_AUDIT.md) | Class 9 |
| Weekly status | [reports/](reports/) | Every week |

## AI use

Per [docs/team-contract.md](docs/team-contract.md): disclose AI assistance in each pull request (which tool, for what purpose, and how the output was checked), and record the tools used here before submission. Every member must be able to explain every line they submit. Never paste secrets, keys, or personal data into an AI tool.

---

## How this repository grows

This starter gives you the **structure** only. You set up each engineering practice yourselves, after it has been shown in class. By the end of the term your repository is run like a real product.

| You add | Shown in | Due |
|---|---|---|
| This repository (from the template); teammates and the instructor (**@Lazyb0y**) as collaborators | Class 1 | Class 1 homework |
| Jira site and the GitHub for Atlassian connection | Class 1 | Class 1 homework |
| Issue forms in `.github/ISSUE_TEMPLATE/` (help request, project idea, bug report) and `config.yml`, copied from the reference repository | Class 1 | Class 1 homework |
| Project-idea issue; the team contract merged through your first pull request | Class 1 | Class 1 homework |
| Licence file | Class 2 | Before Class 3 |
| Branch protection on `main`, pull-request template, `CODEOWNERS`, merge settings, `CONTRIBUTING.md`, `.env.example` | Class 3 | Class 3 homework |
| CI workflow with required checks, Dependabot, secret scanning with push protection, Postman tests in CI | Class 7 | Class 7 homework |
| Docker Compose, deployment on release tags, releases and `CHANGELOG.md` | Class 8 | Class 8 homework |
| CodeQL code scanning, `SECURITY.md`, private vulnerability reporting | Class 10 | Class 10 homework |

**Rule:** don't add a practice before it has been shown in class, unless you already know how it works and can explain it in a viva. Adding something early is allowed, never required, and earns no extra marks. Milestones only check what has already been taught.
