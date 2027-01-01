# Qonnect Architecture

**Style:** Modular monolith with a typed frontend, typed API, shared contracts, and a PostgreSQL-compatible relational database.  
**Deployment shape:** One Node.js API process and one static frontend build; PostgreSQL and local media storage are external state.  
**Last updated:** 26 December 2026

---

## 1. System overview

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Browser                                                              │
│ React 18 SPA · React Router · CSS Modules · Fetch API client          │
└───────────────┬──────────────────────────────────────────────────────┘
                │  HTTPS, httpOnly session cookie
                ▼
┌──────────────────────────────────────────────────────────────────────┐
│ Express API (Node.js 20+)                                             │
│ Helmet · CORS · origin check · rate limits · cookie session           │
│ Routes → services → SQL                                               │
│ Sharp image pipeline · SMTP adapter · audit/notification helpers      │
└───────────────┬───────────────────────────────┬──────────────────────┘
                │                               │
                ▼                               ▼
┌──────────────────────────────┐   ┌───────────────────────────────────┐
│ PostgreSQL                    │   │ Upload directory                  │
│ (or embedded PGlite)           │   │ WebP originals + thumbnails       │
│ All relational state           │   │ Served only through /api/v1/media │
└──────────────────────────────┘   └───────────────────────────────────┘

Development: Vite on :5173 proxies /api to Express on :4000.
Production: Express serves apps/web/dist and the API on one origin.
```

### Key properties

- **Modular monolith.** No microservices, message broker, cache cluster, or separate search engine.
- **Server-authoritative.** Permissions, ownership, validation, counters, and state transitions are enforced in the API.
- **Shared contracts.** `@qonnect/shared` exports constants, DTOs, and Zod schemas consumed by both apps. The package ships TypeScript source and is bundled into the API/web builds.
- **Database portability.** A small adapter exposes the same `query`/`transaction` API over `pg` or PGlite. SQL stays PostgreSQL-compatible.
- **Opaque session cookies.** Sessions are database records with hashed tokens, not JWTs, so logout and password changes revoke access immediately.
- **Storage behind authorization.** Uploads never receive public file-system URLs.

---

## 2. Repository boundaries

```text
apps/api
  migrations/        Forward-only SQL
  src/config.ts      Environment validation and derived paths
  src/app.ts         Middleware, routing, error handling
  src/server.ts      Startup, migrations, seeding, shutdown
  src/db/            Adapter, migration runner, demo seed
  src/lib/           Auth, identity mapping, mail, images, validation, activity
  src/routes/        HTTP contracts and resource-level rules
  src/services/      Feed, users, academic read models, post mutations
  src/scripts/       migrate / seed CLIs
  tests/             Vitest + Supertest integration suites

apps/web
  src/api/           Typed fetch client and error normalisation
  src/auth/          Session context, guards, auth shell
  src/components/    Reusable primitives and content components
  src/layout/        Desktop rail, mobile navigation, account banner
  src/pages/         Route-level screens
  src/styles/        Semantic light/dark tokens and global prose/reset
  src/theme/         Theme source of truth and Appearance selector
  src/lib/           Formatting, hooks, resource loading
  public/            Static assets, favicon, robots.txt, pre-paint theme-init.js

packages/shared
  constants.ts       Roles, statuses, post types, report reasons, limits
  schemas.ts         Zod request validation shared by client and server
  types.ts           Camel-cased DTOs returned by the API
```

### Dependency direction

```text
web ───────► shared
api ───────► shared
shared ────► (zod only)
```

The shared package never imports app code. The frontend never imports API source. Runtime secrets stay in the API process.

---

## 3. Request lifecycle

### 3.1 Read request

1. Browser calls the typed API client (`apps/web/src/api/client.ts`) with `credentials: 'include'`.
2. Vite proxies `/api` to Express in development; production uses the same origin.
3. Express applies Helmet, CORS, body parsing, cookies, request logging, and session attachment.
4. A route validates query parameters with a Zod schema.
5. A service builds one or a small number of aggregate SQL queries and maps database rows to DTOs.
6. Express returns JSON. The web client throws a typed `ApiError` for non-2xx responses.
7. The page renders loading, empty, error, or success states from the resource hook.

### 3.2 Write request

1. Origin check rejects a browser request from an unknown origin.
2. `attachSession` resolves the cookie's hashed token to an active session and user, or leaves `req.auth` empty.
3. A guard (`requireParticipant`, `requireFaculty`, `requireModerator`, `requireAdmin`) checks the required permission.
4. The route validates the body with the shared Zod schema.
5. Resource-level checks confirm ownership/state (for example, only the asker may accept; the author cannot upvote their own post).
6. A transaction performs the mutation plus its notification/audit/side effects.
7. The route reloads the canonical DTO and returns the correct status code.

### 3.3 Error lifecycle

```text
Zod failure          → 400 VALIDATION_ERROR + field map
ApiError             → declared status + stable code + safe message
Multer size error    → 400 UPLOAD_ERROR
Malformed JSON       → 400 INVALID_JSON
Unknown API route    → 404 NOT_FOUND
Unexpected exception  → 500 INTERNAL_ERROR, logged server-side without internals
```

`asyncHandler` forwards rejected promises to the central error middleware. Route handlers do not write ad-hoc error shapes.

### 3.4 Session lifecycle

```text
register → account pending_email_verification
verify-email → token consumed, pending_student_id_review, session created
login → session record + httpOnly cookie
request → join auth_sessions/users, refresh permissions from DB
logout → revoke current session, clear cookie
password change/reset → revoke all sessions (current may be preserved on authenticated change)
admin approval → account status changes; next request/me fetch sees new permissions
```

Session tokens are 32-byte random values. Only SHA-256 hashes are stored. The cookie is `httpOnly`, `SameSite=Lax`, `Secure` in production, and expires after `SESSION_TTL_DAYS`.

---

## 4. Module responsibilities

### 4.1 Configuration (`config.ts`)

- Walks up to the workspace root so root `.env` works from any script.
- Shell environment wins over `.env`.
- Validates all values with Zod and exits loudly on invalid configuration.
- Parses booleans strictly; a typo in a security flag fails startup.
- Refuses production without `DATABASE_URL`, with `EXPOSE_DEV_EMAIL_LINKS=true`, or with `DISABLE_RATE_LIMIT=true`.
- Caps image counts/bytes at the shared limits; environment values can lower but not raise them.
- Derives origins, upload/DB paths, TLS CA path, mail settings, and limits.
- Owns the UIU email-domain allowlist check.

### 4.2 Database adapter (`db/index.ts`)

- Lazy singleton connection.
- Uses `pg.Pool` when `DATABASE_URL` is set; otherwise PGlite in `data/pglite`.
- Production refuses to fall back to PGlite.
- Production uses verified PostgreSQL TLS for non-loopback hosts; `sslmode=no-verify` and unverified compatibility modes are rejected, and `DATABASE_SSL_CA` supplies a private CA bundle.
- SSL query parameters are stripped from the connection string so URL parameters cannot overwrite the authoritative `ssl` options.
- Pool connection, idle, and statement timeouts are bounded.
- Exposes `query`, `exec`, `transaction`, `kind`, and `close`.
- Transactions roll back on error and release the client.
- Same SQL and `$n` parameters for both engines.

### 4.3 Migration runner (`db/migrate.ts`)

- Creates `schema_migrations`.
- Applies sorted `.sql` files once, each inside a transaction.
- PostgreSQL takes a transaction-scoped advisory lock and re-checks the ledger before applying, so replicas starting together cannot double-run a migration.
- Splits plain statements; the schema intentionally avoids dollar-quoted procedural bodies.
- Runs automatically at startup when `AUTO_MIGRATE=true`, or through `npm run migrate`.
- `AUTO_MIGRATE` defaults to false in production; migrations should normally be a release step.

### 4.4 Seed (`db/seed.ts`)

- The seed CLI refuses production unless `ALLOW_PRODUCTION_SEED=true`; server auto-seeding is ignored in production regardless of `AUTO_SEED`.
- Runs only when the database has no members (`ifEmpty`).
- Inserts UIU, departments, sessions, subjects, fictional members, posts, answers, comments, evaluations, upvotes, reports, notifications, and audit entries.
- Generates academic WebP illustrations through Sharp so image layouts can be demonstrated without external assets.
- Uses one bcrypt hash for the demo password to keep seeding fast, while still exercising the real login path.

### 4.5 Auth and identity

- `lib/auth.ts` — hashing, cookie helpers, session creation/revocation, `attachSession`, guards.
- `lib/identity.ts` — row-to-DTO mapping, avatar initials, date normalisation, permission derivation.
- `services/users.ts` — user/profile queries and public stats.
- `routes/auth.ts` — registration, verification, login/logout, password reset.
- `routes/users.ts` — profile edit, password change, session revocation, public profile, people search.

Permission derivation is centralised:

```text
canParticipate    = account_status = active
canModerate       = active AND role ∈ {moderator, admin}
canAdminister     = active AND role = admin
canFacultyVerify  = active AND role = faculty AND faculty_status = approved
```

### 4.6 Academic structure

- `services/academic.ts` reads departments, sessions, subjects, and subject detail with counts.
- `routes/academic.ts` exposes public structure/discovery.
- Admin CRUD lives in `routes/admin.ts`; it generates unique slugs and writes audit entries.
- Registration stores a department and optional session; posts may also store a session.

### 4.7 Posts, feeds, and social writes

- `services/posts.ts` builds feed summaries and full post detail with bounded aggregate subqueries.
- `services/postMutations.ts` synchronises tags and owned media inside a transaction.
- `routes/posts.ts` handles create/edit/delete, upvotes, comments, answers, evaluations, acceptance, and faculty verification.
- The popular score is a transparent SQL expression; see `docs/PRODUCT_SPEC.md`.

The feed query uses correlated aggregate subqueries rather than per-post follow-up queries, avoiding N+1 behaviour while keeping the SQL portable to PGlite.

### 4.8 Media

- Multer buffers one file with a hard byte limit and tight multipart field limits.
- Sharp reads the actual format, accepts only JPEG/PNG/WebP, enforces an input-pixel limit, rotates by EXIF orientation, strips metadata through re-encoding, resizes, and writes WebP original + thumbnail.
- Storage initialization is awaited before the server starts listening.
- Both variants are written together; a partial failure removes any generated files, and missing variants are treated as already clean.
- `mediaPath()` rejects traversal and enforces root containment; serving and cleanup share it.
- The database stores owner, storage keys, dimensions, size, and alt text.
- `routes/media.ts` authorises every read. Public only when the attached post is published; owner and moderators see hidden/unattached media.
- `npm run cleanup:media` is a dry-run-by-default operator command for unattached files, protected by file and database locks.
- Files are addressed by generated IDs; original names and EXIF data are discarded.

### 4.9 Reports and moderation

- `routes/reports.ts` resolves the polymorphic target, rejects self-reports, and prevents duplicate open reports.
- `routes/admin.ts` owns report queues, resolution, content state changes, notifications, moderation records, and audit entries.
- Hiding/removing content is a status change, not a hard delete, so ownership and audit history remain coherent.

### 4.10 Notifications and audit

- `lib/activity.ts` exposes `createNotification` and `audit` and accepts either a transaction client or the shared DB.
- Notifications are created in the same transaction as the action they describe.
- Audit metadata is JSON, with actor and entity references.
- The inbox returns the latest 50 notifications plus an unread count.
- Admin-only audit view returns the latest 100 entries with actor mapping.

### 4.11 Mail

- `lib/mailer.ts` renders and submits verification and password-reset messages through a pooled Nodemailer SMTP transport.
- Production requires authenticated TLS: port 465 implicit TLS, port 587 STARTTLS, and explicit encryption on provider alternate MSA ports. Port 25 is rejected; TLS 1.2+ and certificate verification are enforced.
- `routes/auth.ts` writes the user, hashed token, and encrypted outbox event in one transaction. `services/emailOutbox.ts` claims due rows with `FOR UPDATE SKIP LOCKED`, retries transient failures, dead-letters permanent ones, recovers leases, and wipes token-bearing payloads at acceptance/expiry.
- Token payloads use AES-256-GCM with additional authenticated data bound to the outbox row id; `EMAIL_OUTBOX_ENCRYPTION_KEY` is mandatory in production.
- Development without SMTP uses a console sink that masks recipients and never prints bodies or links. `EXPOSE_DEV_EMAIL_LINKS` may return one-time links to the local UI/API; it is forbidden in production.
- Verification links are GET-safe: the page only renders confirmation; a POST consumes the token once.
- HTML is table-based and responsive; all dynamic values are escaped and a plain-text alternative is always included.
- Operational commands: `mail:check`, `mail:smoke`, `outbox:status`, `outbox:retry`. Public health/readiness report aggregate status only (rate-limited); detailed mail mode, error codes, and outbox counts are served by the admin-only `GET /api/v1/admin/diagnostics` route.

### 4.12 Theme runtime

- `theme/ThemeContext.tsx` is the single source of truth for Light, Dark, and System. Explicit modes persist under `qonnect-theme`; System follows `prefers-color-scheme` live.
- `public/theme-init.js` applies the resolved theme before first paint. It is external because production CSP allows only `'self'` scripts.
- `styles/tokens.css` defines semantic light and dark palettes under `html[data-theme]`; components consume tokens rather than light-only literals.
- `styles/global.css` applies the canvas on `html`, so the resolved background propagates and is visible to contrast tooling.
- `theme/ThemeSelector.tsx` provides the accessible Appearance control in Settings.

---

## 5. Frontend architecture

### 5.1 Providers

```text
BrowserRouter
└── AuthProvider          session query, login/logout/refresh
    └── ToastProvider     global transient feedback
        └── App           routes
```

Server data is fetched per screen with `useApiResource`, which handles aborting stale requests, loading, error, retry, and refetch. There is no global cache; navigating back intentionally shows fresh community content.

### 5.2 Routing and guards

- Public editorial routes own their shell (landing/auth).
- Product routes share `AppLayout`.
- Page routes are loaded with `React.lazy`; the landing page remains in the entry chunk for fast first paint.
- An application error boundary catches render failures and offers recovery.
- `RequireAuth` blocks unauthenticated account pages and shows a retry state when the session cannot be confirmed because of a transient error.
- `RequireParticipant` blocks the composer for pending/rejected/suspended accounts.
- `RequireModerator` blocks the admin desk.
- The backend repeats every check; guards are UX, not security.
- Route changes scroll to top and focus `#main-content`.

### 5.3 Page composition

Each page owns its module CSS and resource state. Reusable visual primitives are centralised in `components/ui.tsx`. Content-specific components (PostCard, ImageGallery, UpvoteButton, Markdown, dialogs) are separate so feed, detail, profile, and admin screens share behaviour.

### 5.4 Composer data flow

1. Load academic structure and (for edits) the existing post.
2. Upload images individually with progress/error state.
3. Keep returned media IDs in local state with previews and remove/reorder controls.
4. Submit post fields + media IDs in one request.
5. API validates ownership and links media transactionally.
6. Navigate to the post detail on success, showing a toast.

### 5.5 Error and empty handling

- API errors carry `error.code`, `error.message`, and optional `fields`.
- Form components map field errors next to inputs.
- Resource-level errors show a retry action rather than a blank page.
- Empty states explain what the member can do next.
- Toasts are used for transient success/failure, not for validation that belongs inline.

---

## 6. Data flow examples

### Create a question with images

```text
Composer
  POST /media (× n)                    → media rows, private
  POST /posts {imageIds,...}           → validate academic context
                                         transaction:
                                           insert post
                                           verify media ownership
                                           link media + sort order
                                           upsert tags + post_tags
                                         reload PostDetail
  navigate /posts/:id
```

### Upvote toggle

```text
POST /posts/:id/upvote
  requireParticipant
  load published post; reject self-upvote
  transaction:
    INSERT ... ON CONFLICT DO NOTHING RETURNING
    if inserted → notification
    else       → DELETE existing row
    COUNT(*)   → response
```

### Faculty verification

```text
POST /answers/:id/faculty-verify
  requireFaculty (active + faculty + approved)
  verify answer and parent post are published
  transaction:
    set verifier, timestamp, note
    audit answer.faculty_verify
    notify answer author
  reload post detail
```

### Admin student review

```text
POST /admin/students/:id/review
  requireAdmin
  reject self-review
  require current status = pending_student_id_review
  transaction:
    set active or rejected
    notify member
    audit student.verification_{decision}
  next /auth/me reflects new permissions without re-login
```

---

## 7. Security architecture (summary)

Detailed controls and residual risks are in `docs/SECURITY.md`.

- Server-side RBAC and ownership checks on every write.
- Parameterised SQL throughout.
- Zod validation on bodies, queries, and route params where applicable.
- Helmet security headers and a restrictive CSP.
- CORS allowlist plus a production-enforced same-origin check for cookie-authenticated writes; missing origins are rejected in production and cross-origin writes are rejected before JSON parsing.
- API responses default to `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`; SPA HTML is served `no-cache` while hashed assets stay immutable. Text responses above 1 KB are compressed; media is not.
- Rate limits: 20 login/register attempts per 15 min; 20 email-token actions per hour; 40 uploads per hour; 120 public health probes per minute; 900 general writes per 15 min per IP (reads skipped).
- Passwords hashed with bcrypt cost 12; unknown-email logins perform a dummy comparison.
- Opaque session tokens hashed at rest; sessions revocable.
- Single-use verification/reset tokens are claimed atomically inside their account transaction.
- Uploaded files re-encoded, metadata stripped, served only through authorization; paths are root-contained.
- Production database startup requires PostgreSQL and verified TLS.
- No private student IDs in public DTOs, logs, or URLs.
- Production output omits stack traces.

---

## 8. Deployment architecture

### Single-origin production (implemented)

```text
Client ── HTTPS ──► Reverse proxy / platform TLS
                        │
                        ▼
                 Node/Express process
                 ├── /api/v1/*  REST
                 ├── /assets/*  immutable hashed Vite assets
                 └── /*         index.html for client routes

PostgreSQL  ◄──────────┘
Upload volume ◄────────┘
SMTP provider ◄───────── outbound
```

Build steps:

```bash
npm ci
npm run build          # API bundle + web dist
NODE_ENV=production npm start
```

`AUTO_MIGRATE=true` may apply migrations at boot, or migrations can be a pre-deploy step. `AUTO_MIGRATE` defaults to false in production. `AUTO_SEED=false` is required for public deployments.

### Scaling notes

The API is stateless except for the local uploads directory. To run multiple instances:

1. Move media to object storage behind the existing storage boundary.
2. Use a managed PostgreSQL connection pooler if connection counts demand it.
3. Keep sessions in the database; no sticky sessions are required.
4. Put TLS and compression at the platform/proxy layer.

### Health and shutdown

- `GET /api/health` executes `SELECT 1`, verifies upload-volume readability/writability, and reports the adapter kind plus aggregate `database`, `storage`, `mail`, and `outbox` status; provider modes, error codes, and queue counters are available only from `GET /api/v1/admin/diagnostics` (admin authenticated). The public probe is rate-limited to 120 requests/minute per IP.
- `GET /api/health/ready` reports `ready` only when mail verifies; `/api/health/live` is a minimal liveness probe. Only aggregate status is public.
- Graceful shutdown stops accepting connections, closes the DB pool and outbox worker, and forces exit after 10 seconds.
- Request timeout 30 s; headers timeout 35 s.

---

## 9. Testing architecture

- Vitest + Supertest import the real Express app and use the real database adapter.
- `vitest.config.ts` provisions an ephemeral per-run PGlite data directory and upload directory before application configuration loads. Tests ignore `DATABASE_URL` from a checkout `.env`; a non-empty shell `DATABASE_URL` targets that disposable PostgreSQL database instead. Both temporary directories are removed by global teardown (and on setup failure).
- A global setup applies migrations (through `004_cleanup_and_review_indexes.sql`) and seeds demo data once in that isolated database and upload directory.
- Suites run sequentially because they share one database; Vitest 5.1.2 runs them.
- Each run creates unique members and academic records; cleanup removes members by run-specific email prefix and dependent rows by cascade.
- Seed/demo records are read-only fixtures, including posts created by seeded accounts during tests, which are deleted explicitly.
- Admin-created departments/subjects are deleted explicitly after the admin suite.
- Tests exercise both sides of every permission boundary (author vs non-author, faculty vs student, moderator vs admin).
- Seeded full images and thumbnails are fetched through the real media route in the public discovery suite, catching missing or unreadable demo artwork; missing media files return an uncached JSON 404.
- Current result: 78 passing tests across 10 suites (26 December 2026).

See `docs/TEST_PLAN.md` for the matrix and current results.

---

## 10. Deliberate trade-offs

| Choice | Why | Cost / future path |
|---|---|---|
| Modular monolith | Fits a solo developer and pilot scale; simple transactions | Extract services only when independent scaling is justified |
| CSS Modules over Tailwind | Editorial design benefits from semantic, component-scoped CSS | More files; tokens keep consistency |
| Shared Zod source package | One validation contract for browser and server | Builds must bundle TS source; Vite/tsup configured accordingly |
| PGlite fallback | Zero-setup demo and tests | Slightly different performance/feature envelope; production uses PostgreSQL |
| Opaque DB sessions | Immediate revocation and simple audit | One indexed lookup per authenticated request |
| Local media storage | Simple, portable MVP | Needs object storage for multi-instance |
| Time-decayed popularity | Explainable and testable | Not personalised; accepted answers add only a small bonus |
| Soft content removal | Preserves audit/ownership context | Requires status filters everywhere; implemented centrally |
| Manual student-ID review | No authoritative roster integration exists | Admin workload; documented as an institutional limitation |

---

## 11. Operational risks

- **SMTP outage:** registration still commits and queues the email durably; the worker retries with backoff. The member can request a fresh link after the provider recovers. Production never falls back to console/mock delivery.
- **Lost upload volume:** media rows would point to missing files; back up database and media together.
- **Admin bottleneck:** launch activation depends on manual student-ID review.
- **PGlite single-process use:** do not run multiple API instances against the same embedded data directory.
- **Search growth:** `ILIKE` scans become expensive at large scale; move to PostgreSQL full-text or a search service later.
- **No email bounce handling:** invalid addresses are discovered by the member, not an automated suppression system.

These are recorded in the roadmap with mitigation candidates.
