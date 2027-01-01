# Qonnect

**Connect Knowledge. Share Answers.**

Qonnect is a premium, editorial academic community for United International University (UIU) students. Guests can read the public academic commons; verified UIU students can ask questions, publish explanations and diagrams, discuss subjects, upvote useful posts, and evaluate answers. Approved faculty can add a separate Faculty Verified signal.

This repository is a complete, runnable MVP:

- React 18 + TypeScript frontend with CSS Modules.
- Express + TypeScript REST API.
- PostgreSQL schema with migrations, or embedded PGlite for a zero-setup local start.
- Shared Zod validation and TypeScript contracts used by both apps.
- Real authentication, sessions, student-ID review, moderation, notifications, uploads, tests, and responsive layouts.
- Complete Light / Dark / System appearance with persistence, live OS preference, and pre-paint theme resolution.
- Durable encrypted email outbox with authenticated SMTP, retries, dead-lettering, single-use expiring links, and honest delivery states.
- Fail-closed production configuration for database TLS, origins, migration startup, SMTP/TLS, outbox encryption, and upload limits.
- Dependency-clean release tree: `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities** as of 26 December 2026 (nodemailer 10, sharp 0.35, Zod 4, React Router 7, Vite 8, Vitest 5, tsup 9).

No engagement numbers, testimonials, or admin metrics in the UI are invented. The seeded community is explicitly fictional demo data.

---

## Quick start

### Requirements

- Node.js **22 LTS+** (Vitest 5's reporter requires `Map.groupBy`, available from Node 22)
- npm **10+**
- Optional: PostgreSQL **14+** for the production-like local setup
- Linux/macOS, or Windows with WSL2

### Zero-setup start (embedded PGlite)

```bash
npm install
cp .env.example .env
npm run seed        # creates data/pglite, applies migrations, seeds the demo community
npm run dev
```

Open <http://localhost:5173>. The API runs at <http://localhost:4000>.

`npm run seed` is idempotent: if the database already contains members it exits without overwriting them. It also generates the seven demo illustration pairs (full WebP + thumbnail) in `uploads/`. To start the demo from scratch, stop the dev servers, delete `data/pglite` and `uploads/`, then run `npm run seed` again so the database rows and media files are recreated together.

### Local PostgreSQL (recommended for development close to production)

Create a database and point `DATABASE_URL` at it:

```bash
createdb qonnect
# .env
DATABASE_URL=postgres://your-user@127.0.0.1:5432/qonnect

npm run migrate
npm run seed
npm run dev
```

Both adapters use the same SQL and migrations. By default `npm test` creates a throwaway PGlite database and upload directory for the run, applies migrations, and seeds the demo records automatically — it does not read `DATABASE_URL` from `.env` or touch `data/pglite`. Supply a non-empty shell `DATABASE_URL` to run the suite against a disposable PostgreSQL test database instead. PGlite is intentionally restricted to development and tests; production startup refuses to run without `DATABASE_URL`.

### Demo accounts

All seeded accounts use the password **`QonnectDemo!24`**.

| Role | Email | Handle | What to try |
|---|---|---|---|
| Administrator | `admin@uiu.ac.bd` | `ayesha` | Student-ID review, faculty approval, academic records, audit log |
| Moderator | `moderator@uiu.ac.bd` | `rafid` | Reports, content moderation, overview metrics |
| Faculty | `faculty@uiu.ac.bd` | `farhana` | Faculty-verify an answer |
| Student (asker) | `nusrat@uiu.ac.bd` | `nusrat` | Feed, composer, own profile, accept an answer |
| Student (contributor) | `arif@uiu.ac.bd` | `arif` | Answer, comment, evaluate, upvote |
| Pending review | `pending@uiu.ac.bd` | `tasnim` | Read-only pending student-ID state |

The demo includes 10 fictional members, 3 departments, 8 subjects, 13 published posts covering all four post types, structured answers, evaluations, faculty verification, reports, notifications, and generated academic illustrations.

> These accounts and student IDs are demo fixtures only. They must never be enabled on a public deployment.

---

## What is implemented

### Academic onboarding and trust

- UIU email allowlist in configuration (`UIU_EMAIL_DOMAINS`, default `uiu.ac.bd`).
- Private, normalized, unique student ID.
- Email ownership verification with hashed, single-use, expiring tokens.
- Explicit account states: email verification, student-ID review, active, rejected, suspended.
- Admin-only student-ID approval/rejection with an optional note and audit entry.
- Separate faculty nomination then approval; faculty verification is distinct from student verification.
- Revocable server-side sessions in `httpOnly`, `SameSite=Lax` cookies; secure cookies in production.

### Content and engagement

- Four post types: **Question**, **Discussion**, **Knowledge**, **Image**.
- One to five images per post, 10 MB each by default.
- Server-side image signature validation, EXIF/GPS stripping, auto-orientation, WebP re-encoding, and thumbnails.
- Private unattached uploads; moderated media remains visible only to its owner and moderators.
- One toggleable upvote per member per post; self-upvotes rejected by the API.
- Comments on all post types.
- Structured answers on questions only.
- One correctness evaluation per member per answer; changing a verdict updates the existing row.
- Marking an answer incorrect requires a written explanation.
- Accepted answers by the asker only; the asker cannot accept their own answer.
- Faculty Verified status with verifier identity, timestamp, and optional note.
- Reports for posts, comments, and answers, with duplicate-open-report protection.
- Moderation hide/restore/remove actions, report resolution, notifications, and an audit trail.
- In-app notifications for answers, comments, upvotes, evaluations, acceptance, faculty verification, moderation, reports, and account review.
- Latest and popular feeds, filters for type/subject/department/session/author, and text search.
- Markdown rendering with raw HTML disabled.

### Administration

- Dashboard metrics from live SQL counts.
- Student-ID review queue.
- Faculty nomination, approval, and revocation.
- Report queue with resolution notes.
- Content moderation with notes.
- Department, session, and subject creation.
- Administrator-only audit log.

### Frontend experience

- Editorial warm-paper design built on semantic CSS tokens.
- Newsreader for display/reading, Inter for UI, Noto Sans Bengali for Bangla.
- Responsive desktop rail and mobile bottom navigation.
- Accessible focus states, keyboard-operable dialogs, reduced-motion support, and no horizontal overflow at 360–390 px.
- Loading skeletons, empty states, error/retry states, and toasts.
- Real image lightbox with keyboard navigation and focus return.
- Account settings, password change, session revocation, and notification inbox.
- Admin desk with responsive queues and forms.

---

## Repository layout

```text
.
├── apps/
│   ├── api/                 Express API, migrations, seed, integration tests
│   │   ├── migrations/      Forward-only SQL schema
│   │   ├── src/
│   │   │   ├── db/          PGlite/pg adapter, migrations, demo seed
│   │   │   ├── lib/         Auth, mail, images, identity, validation, activity
│   │   │   ├── routes/      HTTP route modules
│   │   │   ├── services/    Feed, users, academic, post mutation logic
│   │   │   ├── scripts/     migrate and seed CLIs
│   │   │   ├── app.ts       Express middleware and routing
│   │   │   └── server.ts    Startup, migration, seed, shutdown
│   │   └── tests/           Vitest + Supertest integration suites
│   └── web/                 React app, routes, components, CSS Modules
├── packages/
│   └── shared/              Shared types, DTOs, constants, Zod schemas
├── docs/                    Product, design, architecture, API, database, security, QA
├── uploads/                 Local media storage (gitignored)
├── data/                    PGlite data and local Postgres files (gitignored)
├── eslint.config.mjs
└── README.md
```

Entity-relationship diagram, module boundaries, and data flow live in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/DATABASE.md`](docs/DATABASE.md).

---

## Scripts

Run from the repository root.

| Command | Purpose |
|---|---|
| `npm run dev` | API and Vite dev server together |
| `npm run build` | Type-check and build API and web for production |
| `npm start` | Start the built API; serves `apps/web/dist` in production |
| `npm run migrate` | Apply pending migrations |
| `npm run seed` | Seed demo data when the database is empty |
| `npm run cleanup:media` | Dry-run orphan-media cleanup; add `-- --apply` to delete |
| `npm run mail:check` | SMTP connectivity/authentication/TLS diagnostic |
| `npm run mail:smoke` | Send a controlled smoke message (requires `MAIL_SMOKE_TO`) |
| `npm run outbox:status` | Show safe outbox counts and failed event codes |
| `npm run outbox:retry` | Requeue a recoverable failed event (`-- <event-id>`) |
| `npm run typecheck` | TypeScript checks for API and web |
| `npm run lint` | ESLint across shared, API, tests, and web |
| `npm test` | Vitest integration suites against a freshly provisioned schema/seed |
| `npm run format` | Prettier write |
| `npm run check` | Typecheck → lint → tests → production build |

Individual workspace scripts are available with `npm run <script> -w @qonnect/api` or `-w @qonnect/web`.

### Tests

The API test harness runs sequentially because all suites share one database. Before the run, `vitest.config.ts` provisions an ephemeral per-run PGlite data directory and upload directory; a Vitest global setup applies migrations and seeds the demo community, and both temporary directories are removed after the run. Each suite creates uniquely named members and removes them afterwards; seed data is treated as read-only. A non-empty shell `DATABASE_URL` switches the suite to that disposable PostgreSQL database (uploads remain ephemeral).

Current suites cover:

- Health, public overview, feed structure, subject lookup, API 404 format.
- Registration validation, domain checks, duplicate student IDs, email verification, inactive-account gating, login/logout, password reset, and concurrent single-use token consumption.
- Post lifecycle, ownership, feed filters, deep-page totals, tag search, upvote toggling, self-upvote rejection, comments, moderation.
- Full answer evaluation, explanation requirement, faculty verification, acceptance, answer ownership.
- Image uploads, actual-content validation, WebP delivery, media privacy, unauthorized attachment.
- Admin/moderator separation, student approval/rejection, faculty nomination/approval, reports, moderation, academic CRUD, audit trail.
- Public profile privacy, profile updates, people search, profile answers, notifications, password change.
- Production configuration guards, PostgreSQL TLS policy, strict boolean parsing, origin/CSRF policy, and media-path containment.
- Production SMTP/TLS validation, encrypted outbox atomicity, retry/backoff, dead-lettering, lease recovery, token/GET safety, resend cooldown/cap, and HTML/text template escaping.
- Partial image-write cleanup with mocked filesystem failures.

The suite uses real HTTP requests through Supertest and a real PostgreSQL-compatible database; there are no mocked repositories. It currently contains **79 integration tests across 10 suites**, all passing. Tests default to an ephemeral per-run PGlite database and upload directory, both removed after the run, and the seeded image assertions verify every demo full image and thumbnail is served as WebP.

---

## Environment variables

Copy `.env.example` to `.env`. Shell environment variables take precedence over `.env`, which is how production secrets should be supplied.

| Variable | Default | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `PORT` | `4000` | API port |
| `WEB_ORIGIN` | `http://localhost:5173` | Browser origin and fallback email-link base; HTTPS required in production |
| `APP_BASE_URL` | `WEB_ORIGIN` | Absolute base for verification/reset links; HTTPS required in production |
| `API_PUBLIC_ORIGIN` | `http://localhost:4000` | Startup log and CORS allowlist |
| `CORS_ORIGINS` | empty | Comma-separated additional allowed origins |
| `TRUST_PROXY` | `0` | Number of reverse proxies in front of Express |
| `DATABASE_URL` | unset | Required in production; PostgreSQL when set, embedded PGlite only outside production |
| `DATABASE_SSL_CA` | unset | Path to a PEM CA bundle; TLS certificates are verified in production |
| `PGLITE_DATA_DIR` | `data/pglite` | Embedded database directory |
| `UIU_EMAIL_DOMAINS` | `uiu.ac.bd` | Comma-separated allowed email domains |
| `SESSION_TTL_DAYS` | `30` | Server-side session lifetime |
| `BCRYPT_ROUNDS` | `12` | Password hashing cost, 8–15 |
| `UPLOAD_DIR` | `uploads` | Local media storage directory |
| `MAX_IMAGES_PER_POST` | `5` | Can be lowered, not raised above the shared cap |
| `MAX_IMAGE_BYTES` | `10485760` | 10 MB per image; can be lowered, not raised |
| `AUTO_MIGRATE` | `true` outside production; `false` in production | Run migrations on API startup |
| `AUTO_SEED` | `false` | Seed demo data on startup when empty; ignored in production |
| `EXPOSE_DEV_EMAIL_LINKS` | `true` in development | Returns one-time verification/reset links in dev API responses |
| `DISABLE_RATE_LIMIT` | `true` in test | Disable rate limiting for integration runs |
| `SEED_PASSWORD` | `QonnectDemo!24` | Password for all demo accounts |
| `SMTP_HOST` | unset | Required in production; development without it uses a console sink |
| `SMTP_PORT` | `587` | `465` implicit TLS, `587` STARTTLS; port 25 rejected |
| `SMTP_SECURE` | `false` | `true` for port 465 only |
| `SMTP_REQUIRE_TLS` | empty | `true` for port 587 STARTTLS |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | unset | Required together in production; `SMTP_USER`/`SMTP_PASS` aliases accepted |
| `MAIL_FROM_ADDRESS` | unset | Required in production; must be provider-verified |
| `MAIL_FROM_NAME` | `Qonnect` | Sender display name |
| `MAIL_REPLY_TO` | unset | Optional Reply-To address |
| `EMAIL_OUTBOX_ENCRYPTION_KEY` | unset | Required in production; 32 bytes as 64 hex characters or base64 |
| `EMAIL_VERIFICATION_TOKEN_TTL_MINUTES` | `1440` | Verification link lifetime |
| `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` | `60` | Per-account resend cooldown |
| `EMAIL_VERIFICATION_MAX_SENDS_PER_HOUR` | `5` | Per-account hourly cap |
| `EMAIL_OUTBOX_WORKER_ENABLED` | `true` | Must be enabled in production |
| `MAIL_FROM` | `Qonnect <no-reply@qonnect.local>` | Development fallback sender |

Never enable `EXPOSE_DEV_EMAIL_LINKS` or `DISABLE_RATE_LIMIT` in production. Set `DATABASE_URL`, SMTP credentials, and a strong `SEED_PASSWORD` (or do not seed) before deploying.

---

## Production deployment

```bash
npm ci
npm run build
NODE_ENV=production \
DATABASE_URL=postgres://… \
APP_BASE_URL=https://qonnect.example.edu \
SMTP_HOST=… SMTP_USERNAME=… SMTP_PASSWORD=… \
MAIL_FROM_ADDRESS=no-reply@… \
EMAIL_OUTBOX_ENCRYPTION_KEY=… \
npm start
```

The API serves the built SPA from `apps/web/dist` in production, so the app and cookie-authenticated API share one origin. Run `npm run migrate` as a release step, or set `AUTO_MIGRATE=true` deliberately for a first run. Keep `AUTO_SEED=false` on public deployments. See `docs/EMAIL_DELIVERY_SETUP.md` for the complete SMTP, DNS, acceptance, and outbox runbook.

Operational checklist:

- Terminate TLS at the load balancer/reverse proxy and set `TRUST_PROXY` correctly.
- Keep `DATABASE_URL` on a managed PostgreSQL server; use `sslmode=verify-full` (or provide `DATABASE_SSL_CA`) and never use `sslmode=no-verify` in production.
- Persist `UPLOAD_DIR` on a volume or replace the storage adapter with object storage before horizontal scaling.
- Run `npm run cleanup:media` as a dry run first, then `npm run cleanup:media -- --apply` on a maintenance schedule. The command has a 24-hour grace period by default.
- Back up PostgreSQL and the uploads directory together.
- Configure authenticated TLS SMTP, a verified sender address, and a secret-managed outbox key. Production startup fails closed without them; there is no console/mock fallback.
- Publish the provider’s exact SPF, DKIM, and DMARC records, then run `npm run mail:check` and a controlled `npm run mail:smoke`.
- Set `SESSION_TTL_DAYS` to an appropriate window and rotate secrets at the infrastructure level.
- Run `npm run check` before deploying.
- Review `docs/SECURITY.md` for the threat model and known residual risks.
- Enable dependency scanning and platform logs; see the security doc for retention guidance. Public `/api/health` is aggregate-only and rate-limited; authenticated administrators can read mail/outbox detail from `GET /api/v1/admin/diagnostics`.

### CI

A GitHub Actions workflow is included at `.github/workflows/ci.yml`. It starts PostgreSQL, installs dependencies, and runs `npm run check` after applying migrations and seed data.

---

## Documentation

- [Product specification](docs/PRODUCT_SPEC.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API reference](docs/API.md)
- [Security and privacy](docs/SECURITY.md)
- [Test plan and results](docs/TEST_PLAN.md)
- [Codebase audit](docs/CODEBASE_AUDIT.md)
- [Optimization log](docs/OPTIMIZATION_LOG.md)
- [Decision log](docs/DECISIONS.md)
- [Roadmap](docs/ROADMAP.md)
- [Changelog](CHANGELOG.md)

---

## Known MVP boundaries

- Student IDs are reviewed manually by an administrator. There is no institutional roster integration, so email verification proves mailbox ownership only, not identity.
- The launch community is UIU-only. The schema is university-scoped for future expansion, but onboarding and discovery intentionally do not expose multi-university features.
- Images are stored on local disk behind an authorized API route. A multi-instance deployment should move them to object storage.
- Search uses portable `ILIKE` matching rather than PostgreSQL full-text ranking; adequate for the pilot scale and documented as a post-MVP improvement.
- Dependency hygiene is current as of 26 December 2026: after major upgrades (nodemailer 10.6.7, sharp 0.35.6, Zod 4.6.7, React Router 7.18.7, Vite 8.4.4, Vitest 5.1.2, tsup 9.0.0, esbuild 0.28.2), both `npm audit --omit=dev` and `npm audit` report **0 vulnerabilities**. Re-run the audit before every deployment; future advisories will appear between passes.
- The web app loads routes lazily: the production entry chunk is about 335 kB raw / 105 kB gzip (up from 290 kB after the React Router 7 upgrade), the largest lazy route (`PostPage`) is about 196 kB raw / 58 kB gzip, entry CSS is about 58 kB raw / 12 kB gzip, and Vite's 500 kB chunk warning is absent. The post detail route remains the largest lazy chunk because of Markdown rendering.
- There are no follows, bookmarks, direct messages, video uploads, AI answer generation, or native apps in this MVP.
- Email delivery requires SMTP configuration in production.
- Media cleanup is an operator command, not an automatic scheduler. Run it from the platform's cron/worker with a persisted upload volume.

Qonnect is an independent student community project and is not an official United International University service.
