# Qonnect Decision Log

**Purpose:** Preserve the owner's confirmed product decisions, record engineering choices made within the approved scope, and make the cost of future changes visible.  
**Rule:** A confirmed product decision changes only after an explicit owner request and a dated entry in this file. Engineering choices may be revised when evidence justifies it, with the reason and affected modules recorded.  
**Last updated:** 26 December 2026

---

## 1. Confirmed product decision record

Copied from the authoritative build brief at project setup and kept current. These are binding for the MVP.

| # | Confirmed decision | Implementation impact |
|---:|---|---|
| 1 | **Launch scope:** UIU-only student community. Guests may browse public content; only approved UIU student accounts may interact. | `UIU_EMAIL_DOMAINS` allowlist; account-status gates; public read routes; participant-only writes; university-scoped schema. |
| 2 | **Registration:** UIU university email plus student ID. Email ownership must be verified. Student ID must be unique and private. Unless a trusted institutional validation method exists, keep the account in a pending student-ID review state until an authorized admin verifies it. | Hashed verification tokens; `pending_email_verification` → `pending_student_id_review` → `active`; admin review queue; private student-ID DTO mapping; unique index. |
| 3 | **Social engagement:** one upvote state per user per post; no downvotes and no likes. Comments remain available on eligible post types. | `post_upvotes` composite primary key; toggle endpoint; self-upvote rejection; no downvote/like schema, routes, or UI. Comments on all four post types. |
| 4 | **Academic Q&A:** answers and comments are distinct. The proposal's answer-correctness evaluation and faculty-verification rules remain in force. | Separate `answers`, `comments`, `answer_evaluations`; incorrect explanation required; one evaluation per evaluator/answer; accepted answers; approved-faculty verification. |
| 5 | **Images:** one or multiple images per post. Use a configurable cap and size limit; proposed MVP default is up to 5 images per post and up to 10 MB per image, subject to technical/storage validation. | `MAX_IMAGES_PER_POST=5`; `MAX_IMAGE_BYTES=10485760`; Sharp signature validation, re-encode, EXIF strip, thumbnails; authorised media delivery. |
| 6 | **Technology:** React + TypeScript frontend; Node.js + Express + TypeScript API; PostgreSQL database. | React 18, Vite 8, React Router 7, Express 4, PostgreSQL 14+ with embedded PGlite fallback, all TypeScript. |
| 7 | **Visual identity:** premium, minimal, editorial; no Reddit visual cloning. | Warm paper/ink/blue/gold tokens; Newsreader + Inter + Noto Sans Bengali; CSS Modules; editorial rules, whitespace, and restrained colour. |
| 8 | **Delivery model:** one human developer assisted by an AI coding agent. Scope and roadmap must reflect this constraint. | Modular monolith; no microservices or premature infrastructure; documentation-first delivery; explicit MVP boundaries and post-MVP backlog. |
| 9 | **Extensibility:** design the database so additional universities can be added in a later release; do not expose that capability in initial registration. | `universities` table; department/session/user foreign keys; no university picker or cross-university discovery in the UI. |
| 10 | **Optional AI image-to-text extraction:** not required for the MVP. Manual entry and upload must work without an external AI service. | Manual alt text and caption fields; no AI dependency or external inference call. |

### Change control

- Items 1–10 above require an explicit owner request to change.
- A change must record the date, reason, alternatives considered, affected modules, and migration/rollback implications.
- No product decision was reopened during implementation.

---

## 2. Engineering decisions

The following choices were made inside the approved stack and scope. Each entry records the decision, why it was chosen, what was rejected, and what it affects.

### D-01 — Monorepo with npm workspaces

**Date:** 4 December 2026  
**Decision:** One repository containing `apps/api`, `apps/web`, and `packages/shared`, managed by npm workspaces.  
**Why:** A solo developer + AI agent benefits from one install, one lockfile, atomic contract changes, and one CI command. The shared package can hold the validation and DTO contract used by both sides.  
**Alternatives considered:** Separate repositories (coordination overhead); a published internal package (release overhead for a pilot); Nx/Turborepo (unnecessary build graph complexity at this size).  
**Impact:** Root scripts orchestrate all workspaces. `@qonnect/shared` ships TypeScript source and is bundled by both apps. The workspace lockfile is committed.

### D-02 — Modular monolith, REST API

**Date:** 4 December 2026  
**Decision:** One Express process with route modules, service modules, a database adapter, and background-free synchronous side effects. REST under `/api/v1`, plus `/api/health`.  
**Why:** The domain is relational and transactional; a monolith keeps authorization, notifications, and audit writes in one transaction. Microservices, queues, and event streaming would add failure modes without pilot-scale benefit.  
**Alternatives considered:** Separate read/write services; GraphQL; tRPC; serverless functions.  
**Impact:** Deployment is one Node process plus PostgreSQL and a media volume. Service extraction is deferred until independent scaling is measured.

### D-03 — CSS Modules, not Tailwind

**Date:** 4 December 2026  
**Decision:** Component-scoped CSS Modules with semantic custom properties in `tokens.css`; no utility framework or component library.  
**Why:** The editorial direction depends on typography, whitespace, prose rhythm, and unusual compositions that are clearer as named component styles. Tokens keep colour, spacing, and type consistent across pages.  
**Alternatives considered:** Tailwind (fast for generic UIs, but class-heavy editorial markup); styled-components (runtime cost and another dependency); a component kit (would fight the art direction).  
**Impact:** More CSS files, but explicit ownership per page/component. Shared primitives live in `components/ui.tsx` and `ui.module.css`. The design system documents every token.

### D-04 — PostgreSQL with a PGlite fallback

**Date:** 4 December 2026  
**Decision:** Use `pg` when `DATABASE_URL` is set; otherwise run embedded PGlite in `data/pglite`. Both go through one minimal adapter (`query`, `exec`, `transaction`, `close`). Production refuses to start without `DATABASE_URL`.  
**Why:** A fresh clone should run without installing a database, while production uses real PostgreSQL. The SQL stays portable because both engines accept PostgreSQL syntax and `$n` parameters.  
**Alternatives considered:** PostgreSQL only (setup friction); SQLite (dialect divergence); an ORM (less control over the aggregate feed queries).  
**Impact:** Migrations avoid procedural bodies and PostgreSQL-only extensions. PGlite is for local/demo/testing only; production uses verified PostgreSQL TLS. Verified against PostgreSQL 16.

### D-05 — Raw SQL with an explicit adapter, no ORM

**Date:** 4 December 2026  
**Decision:** Hand-written parameterised SQL mapped to DTOs through typed row interfaces.  
**Why:** Feed, profile, and admin reads need aggregate subqueries and window counts that are easier to reason about directly. Avoiding an ORM keeps the generated SQL visible and portable to PGlite.  
**Alternatives considered:** Prisma, Drizzle, Kysely.  
**Impact:** Every query is reviewed for parameterisation and index use. Row-to-DTO mapping is explicit in services. Schema changes require a migration and mapper update.

### D-06 — Opaque server-side sessions, not JWT

**Date:** 4 December 2026  
**Decision:** 32-byte random session tokens in `httpOnly`, `SameSite=Lax` cookies; SHA-256 hashes stored in `auth_sessions`; revocable rows.  
**Why:** Logout, password reset, account suspension, and “sign out other sessions” must take effect immediately. A JWT would need a denylist or short expiry to match that behaviour.  
**Alternatives considered:** JWT access/refresh pairs; cookie-signed sessions; third-party auth.  
**Impact:** One indexed session lookup per authenticated request. Sessions are database state and are included in backup/retention planning.

### D-07 — bcryptjs for password hashing

**Date:** 4 December 2026  
**Decision:** bcrypt via `bcryptjs`, cost 12 by default, configurable 8–15.  
**Why:** Mature, well understood, pure JavaScript avoids native build issues on the target environment. Cost 12 is a reasonable interactive default.  
**Alternatives considered:** Argon2id (stronger memory-hard option, native dependency), scrypt.  
**Impact:** Hashing is CPU-bound. Monitor login latency at scale and revisit Argon2id when deployment supports it.

### D-08 — Shared Zod schemas as the validation contract

**Date:** 4 December 2026  
**Decision:** All request validation lives in `packages/shared/src/schemas.ts`; both the browser form and API use it.  
**Why:** One source of truth prevents client/server drift and keeps error messages consistent. Zod is small, typed, and already required by the API.  
**Alternatives considered:** Duplicated validation; JSON Schema; class-validator.  
**Impact:** The web bundle includes the shared schemas. Server-side validation remains mandatory even when the client validates first.

### D-09 — Local disk media storage behind an authorized route

**Date:** 4 December 2026  
**Decision:** Store generated WebP files in `UPLOAD_DIR`; store metadata in `media`; serve only through `/api/v1/media/:id` and `/thumb`. Never expose the directory statically.  
**Why:** It is simple, portable, and keeps privacy rules in one place. It also avoids a cloud dependency for the MVP.  
**Alternatives considered:** S3/R2 with signed URLs; storing bytes in PostgreSQL.  
**Impact:** Single-instance deployment. Database and uploads must be backed up together. Object storage is a documented post-MVP upgrade.

### D-10 — Sharp pipeline for every uploaded image

**Date:** 4 December 2026  
**Decision:** Validate the actual image signature, cap input at 50 MP, auto-rotate, resize, strip metadata, and re-encode to WebP original + thumbnail.  
**Why:** Client MIME and extensions are untrusted. Re-encoding removes EXIF/GPS and normalises formats; server-generated names avoid path and privacy leaks.  
**Alternatives considered:** Trusting MIME; storing originals; client-side-only compression.  
**Impact:** CPU cost per upload; a 40/hour/IP upload limit. Animated images are flattened to a still frame. No antivirus scanning is claimed.

### D-11 — Upvote toggle with a database uniqueness invariant

**Date:** 4 December 2026  
**Decision:** `post_upvotes (post_id, user_id)` composite primary key; POST toggles membership; counts are computed.  
**Why:** The database makes duplicate upvotes impossible, not just the route. The toggle matches the product language and avoids a separate unvote endpoint.  
**Alternatives considered:** Separate vote/unvote endpoints; cached counters; a reactions table.  
**Impact:** Counts are aggregate subqueries. Removing an upvote does not notify the author. Self-upvotes are rejected in the route.

### D-12 — Popular feed is a transparent time-decayed expression

**Date:** 4 December 2026  
**Decision:** `upvotes×1 + comments×0.55 + answers×0.8 + acceptedBonus(2)`, divided by `(ageHours + 2)^1.35`.  
**Why:** A simple, explainable ordering is better than a black-box ranker for a pilot. It is explicitly labelled engagement, not academic quality.  
**Alternatives considered:** Raw upvotes (stale), pure recency (no discovery), ML ranking (no data and no explainability).  
**Impact:** Defined in one SQL expression; no personalisation. A future ranking change needs a decision entry and UI copy review.

### D-13 — Soft deletion and status transitions for content

**Date:** 4 December 2026  
**Decision:** Posts, comments, and answers use `published | hidden | removed`; author deletion is a soft `removed`; moderator actions change status.  
**Why:** Preserves audit history, ownership, accepted-answer references, and the ability to restore. Hard deletes would break moderation and notification context.  
**Alternatives considered:** Hard deletion; a separate archive table.  
**Impact:** Every public read filters status. User hard deletion cascades authored rows; a future anonymisation policy is on the roadmap.

### D-14 — Manual admin review of student IDs

**Date:** 4 December 2026  
**Decision:** Email verification is automatic; student-ID verification is an explicit admin approve/reject decision from `pending_student_id_review`. Self-review is blocked.  
**Why:** No authoritative institutional roster integration is available. Manual review is the conservative path stated in the product decision record.  
**Alternatives considered:** Auto-activate on email verification (weak identity assurance); ID-card upload (more sensitive data); third-party verification (out of scope).  
**Impact:** Admin workload at launch. Review decisions are audited and notify the member. The limitation is documented in `SECURITY.md`.

### D-15 — Separate faculty nomination and approval

**Date:** 4 December 2026  
**Decision:** An admin first nominates (`role=faculty`, `faculty_status=pending`), then a second review approves or revokes. Faculty verification of answers requires `approved`.  
**Why:** A second decision reduces accidental privilege grant and creates a history in `faculty_approvals`.  
**Alternatives considered:** A single grant action; treating all staff as faculty automatically.  
**Impact:** Two admin actions per faculty member. Students and moderators cannot faculty-verify. Verifier identity is public on the answer.

### D-16 — Configurable UIU email domains

**Date:** 4 December 2026  
**Decision:** Registration checks `UIU_EMAIL_DOMAINS` (default `uiu.ac.bd`), normalised and comma-separated. The domain is never hard-coded in route logic.  
**Why:** The exact institutional domain belongs in configuration, as required by the brief. Multiple domains can be supported without a code change.  
**Alternatives considered:** Hard-coding one domain; MX-record validation; an email-domain table.  
**Impact:** A deployment must set the correct domain. Changing domains does not retroactively invalidate existing accounts.

### D-17 — Development email links are opt-in and production-safe

**Date:** 4 December 2026  
**Decision:** Without SMTP, development must remain usable and the API may return one-time links only when `EXPOSE_DEV_EMAIL_LINKS=true`. The original implementation logged verification/reset links to the console. **Superseded by D-28:** the console sink now masks recipients and never prints bodies, tokens, or links; development links are returned only in API/UI responses, and production refuses to start without SMTP.  
**Why:** Local setup must work without a mail provider; a production misconfiguration must not leak account-recovery links.  
**Alternatives considered:** Requiring SMTP for every developer; mail-catching service; no fallback.  
**Impact:** Tests and local onboarding are deterministic. The flag must be off in production and is in the security checklist. **Superseded by D-28:** production no longer warns and continues without SMTP; it refuses to start.

### D-18 — Fictional, idempotent demo seed

**Date:** 4 December 2026  
**Decision:** `npm run seed` populates a complete fictional community only when the database is empty. It refuses production unless `ALLOW_PRODUCTION_SEED=true`.  
**Why:** Real-looking content demonstrates layouts and workflows without fake metrics. Idempotence prevents accidental overwrites.  
**Alternatives considered:** Fixtures per test; partial seed; no seed.  
**Impact:** Demo accounts use one known password. They must never be enabled on a public deployment. The CLI refuses production by default, and server auto-seeding is ignored in production. Seed data is read-only in the integration suite.

### D-19 — Vitest + Supertest integration testing

**Date:** 4 December 2026  
**Decision:** Test the real Express app over HTTP with Supertest and a real database adapter; run files sequentially; migrate and seed in global setup.  
**Why:** The main risks are authorization, transactions, and state transitions, which mocked repositories would hide. A real database catches constraint and SQL issues.  
**Alternatives considered:** Jest with mocked services; Playwright-only; manual Postman collections.  
**Impact:** 78 tests across 10 suites (Vitest 5.1.2), one shared database per run, unique test members, explicit cleanup. By default the shared database and uploads are ephemeral per-run temporary directories (PGlite + `UPLOAD_DIR`) ignored from `.env` and removed after the run; a non-empty shell `DATABASE_URL` targets a disposable PostgreSQL database instead. Seed fixtures are read-only, including seeding-account posts created by tests. Browser E2E remains a gap; one-off Playwright/axe scripts are not committed.

### D-20 — Single root ESLint flat config

**Date:** 4 December 2026  
**Decision:** ESLint 9 flat config covering shared, API, tests, and web; TypeScript ESLint; React Hooks and React Refresh rules for the web app; zero warnings allowed.  
**Why:** One command and one rule set prevent workspace drift. Zero warnings keeps CI meaningful.  
**Alternatives considered:** Per-package configs; Airbnb style; StandardJS.  
**Impact:** `npm run lint` is part of `npm run check`. Formatting is handled by Prettier separately.

### D-21 — Pin Vite 5.4.21 and override Express types

**Date:** 4 December 2026  
**Decision:** Pin web Vite to `^5.4.21` to dedupe with Vitest's Vite 5 dependency; root npm overrides force `@types/express` 4.x.  
**Why:** Vite 6 and Vite 5 in one workspace produced incompatible plugin types. Express 5 types conflicted with the Express 4 runtime.  
**Alternatives considered:** Upgrade Vitest to a Vite 6-compatible major; keep duplicate Vite versions; migrate to Express 5.  
**Impact:** `npm ls vite` is clean. Revisit when Vitest and Vite majors align; the decision is recorded so the pin is not mistaken for carelessness. **Superseded by D-30 (26 December 2026):** Vite 8 and Vitest 5 are now aligned; the Express `@types` overrides remain.

### D-22 — Correct low-contrast metadata tokens during QA

**Date:** 4 December 2026  
**Decision:** Change `--text-muted` to `#646b67` and `--text-faint` to `#68706c` on the warm paper background.  
**Why:** The original muted/faint values measured below WCAG AA for normal text. Metadata must remain legible for low-vision users.  
**Alternatives considered:** Keep the palette and use larger text; lighten the background; add a darker metadata-only token.  
**Impact:** All metadata inherits the corrected tokens. The design-system contrast table records measured ratios. No information relies on colour alone. **Superseded:** D-27 rechecked the same tokens against the darker `paper-deep` band and accent-soft tiles.

### D-23 — No external AI service in the MVP

**Date:** 4 December 2026  
**Decision:** Image descriptions and captions are entered manually; no inference API, API key, or AI-generated answer path exists.  
**Why:** The product decision makes AI optional; adding it would create cost, privacy, and moderation questions unrelated to the core pilot.  
**Alternatives considered:** Automatic alt text; AI answer drafting; OCR.  
**Impact:** No external AI data processing. Manual alt text is optional for uploads and encouraged in the composer.

### D-24 — Documentation as a release artifact

**Date:** 4 December 2026  
**Decision:** Maintain README plus product, design, architecture, database, API, security, test, decision, roadmap, and changelog documents in the repository.  
**Why:** The delivery model is one developer plus an agent; durable context is necessary for review, handover, and safe change. The brief requires these files.  
**Alternatives considered:** A wiki; code comments only.  
**Impact:** Behaviour changes should update the relevant document and the changelog. The API and schema docs are checked against the implementation at release.

### D-25 — Production safety is fail-closed

**Date:** 5 December 2026  
**Decision:** Production startup requires `DATABASE_URL`, verified PostgreSQL TLS, and safe feature flags; the migration runner takes an advisory lock and is opt-in; database-backed media cleanup is an explicit operator command.  
**Why:** Silent PGlite fallback, unverified TLS, automatic migrations on every replica, and untracked orphan files are production hazards that can be decided correctly at startup or by an operator. Fail-closed defaults make misconfiguration visible.  
**Alternatives considered:** Keep permissive local defaults in production; rely on deployment documentation; run cleanup automatically on every boot.  
**Impact:** `AUTO_MIGRATE` defaults to false in production and `npm run migrate` is a release step. `sslmode=no-verify` is rejected, and `DATABASE_SSL_CA` supplies a private CA. `npm run cleanup:media` defaults to a dry run and requires `--apply` with a grace period. The trade-off is a small amount of operator ceremony for predictable, auditable behaviour.

### D-26 — Strict origin check for production writes

**Date:** 5 December 2026  
**Decision:** State-changing requests must carry an allowed `Origin` or `Referer` in production. Development and tests may omit both for non-browser clients. `Sec-Fetch-Site: cross-site` is always rejected.  
**Why:** `SameSite=Lax` is good defence in depth but not a complete CSRF control. A fail-closed origin check closes the gap without adding a token round-trip for this same-origin SPA.  
**Alternatives considered:** A synchroniser CSRF token; relying only on `SameSite`; checking `Origin` only when present.  
**Impact:** Same-origin production deployment is required (the API serves the built SPA). Reverse proxies must preserve `Host` and `Origin`; the expected origin is built from a validated `Host` header. Non-browser integrations need an explicit origin or an API-token design that is not part of this MVP.

### D-27 — Accessibility labels match visible text

**Date:** 5 December 2026  
**Decision:** Darken `--text-muted` to `#5f6662` and `--text-faint` to `#5c635f` for AA contrast on `paper-deep` and accent-soft surfaces, and ensure accessible names include visible text for the avatar link and upvote toggle. Hidden file inputs carry labels; unread state uses hidden text rather than an ARIA label on a span.  
**Why:** The original token pair passed on `paper` but failed at 4.43:1 and 4.13:1 on the stats band, and the composer's active tile reached only 4.36:1. Lighthouse also flagged prohibited ARIA use and label-in-name mismatches. These are real barriers for low-vision and screen-reader users.  
**Alternatives considered:** Local one-off colours on only the offending sections; keeping icons unlabelled; relying on surrounding text for unread state.  
**Impact:** Metadata is slightly darker across the product. The design-system contrast table records the new ratios. Lighthouse accessibility, best practices, and SEO scored 100 on the audited routes. `robots.txt` keeps account and moderation routes out of search results.

### D-28 — Durable encrypted outbox with fail-closed SMTP

**Date:** 11 December 2026  
**Decision:** Production requires authenticated TLS SMTP (port 465 implicit TLS or port 587 required STARTTLS), a verified `MAIL_FROM_ADDRESS`, and a secret-managed 32-byte `EMAIL_OUTBOX_ENCRYPTION_KEY`. Registration and password reset write the account, hashed token, and an encrypted outbox event in one transaction. A worker claims due rows with `FOR UPDATE SKIP LOCKED`, retries transient failures with exponential backoff and jitter, dead-letters permanent failures, recovers expired leases, and wipes token-bearing payloads on acceptance, cancellation, expiry, or terminal failure.  
**Why:** Inline sending lost messages on transient provider failures, and a production warning was not a delivery mechanism. A durable outbox keeps the account and its verification event consistent; encryption protects the raw token needed by a later send; fail-closed configuration prevents a deployment from appearing healthy while email is impossible.  
**Alternatives considered:** Inline `sendMail`; plaintext outbox payloads; Redis/BullMQ; permissive production fallback to console or Ethereal.  
**Impact:** There is no console or mock fallback in production. GET verification links do not consume tokens; an explicit POST does. Resend is enumeration-safe with a per-account cooldown and hourly cap. Operators get `mail:check`, `mail:smoke`, `outbox:status`, and `outbox:retry`. Real-provider acceptance, SPF/DKIM/DMARC, and inbox placement remain owner deployment checks, not code claims.

### D-29 — Single-source Light / Dark / System theme

**Date:** 11 December 2026  
**Decision:** One `ThemeProvider` owns the `light`, `dark`, and `system` modes. Explicit choices persist in `localStorage` under `qonnect-theme`; System follows `prefers-color-scheme` live. A small external `public/theme-init.js` applies the resolved theme before first paint because the production CSP allows only same-origin scripts. Dark mode is a dedicated warm-charcoal semantic palette, not an inversion.  
**Why:** Competing toggles or per-page state produce inconsistent themes and a light flash on reload. System mode must track OS changes without a reload, and storage may be unavailable or blocked.  
**Alternatives considered:** A CSS-only `prefers-color-scheme` query (no explicit choice); an inline pre-paint script (blocked by CSP); a server-side account preference (unnecessary backend scope for the MVP).  
**Impact:** Settings owns the accessible three-option Appearance control. The resolved theme updates `data-theme`, `color-scheme`, and `theme-color`; the real preference is stored, never the derived System result. Storage failure falls back safely to System. Theme QA covers both resolved themes at 1440 and 390.

### D-30 — Upgrade major dependencies to clear all advisories

**Date:** 26 December 2026  
**Decision:** Upgrade production dependencies to `nodemailer` 10.6.7, `sharp` 0.35.6, `zod` 4.6.7, and `react-router` 7.18.7 (replacing `react-router-dom` and importing from `react-router`). Upgrade dev tooling to Vite 8.4.4, `@vitejs/plugin-react` 6.3.1, Vitest 5.1.2, `tsup` 9.0.0, and a root `esbuild` 0.28.2 override so every instance dedupes to the patched release.  
**Why:** `npm audit --omit=dev` reported 5 production advisories at release (1 moderate, 4 high) across nodemailer, react-router, sharp, and zod. Staying on old majors blocked the launch audit gate; peerable upgrades within the existing stack avoid new frameworks or transports.  
**Alternatives considered:** Deferring triage until after launch; accepting the advisories via risk sign-off; replacing Nodemailer/Zod/router with different libraries.  
**Impact:** `npm audit` and `npm audit --omit=dev` report 0 vulnerabilities. Zod 4 schema syntax and React Router 7 imports required small code updates; Vitest 5 removed `minWorkers`; Vite config uses `import.meta.dirname`. The web entry chunk grew from ~290 kB to ~335 kB raw / ~105 kB gzip because of React Router 7; route-level splitting and the absence of a Vite warning remain. Express types stay overridden at 4.x (D-21's Vite pin is superseded; overrides remain).

### D-31 — Aggregate public health with admin-only operational diagnostics

**Date:** 26 December 2026  
**Decision:** Public `/api/health` and `/api/health/ready` expose only aggregate status (`database`, `storage`, `mail`, `outbox`) with no provider modes, error codes, or queue counts, and are limited to 120 requests/minute per IP. Full mail/outbox diagnostics move to `GET /api/v1/admin/diagnostics` behind admin authorization. API responses default to `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`; the SPA fallback is `no-cache`; text responses over 1 KB are compressed.  
**Why:** Public probes should support orchestration without leaking operational topology or being an unauthenticated scraping endpoint. API data is session-scoped and must not sit in shared caches or search indexes.  
**Alternatives considered:** Keeping detailed counts on public health; relying on deployment-network restrictions alone; disabling compression entirely to avoid cache interactions.  
**Impact:** Monitoring still gets safe liveness/readiness; operators with admin sessions or CLI commands get detailed state. Published media keeps its explicit public cache policy; media responses are not compressed.

### D-32 — Tenant-bound academic context and guarded trust transitions

**Date:** 26 December 2026  
**Decision:** Subject, department, and academic-session validation for posts is bound to `req.auth.user.universityId`. Faculty self-verification is rejected by the API and hidden via `canFacultyVerify`. Faculty approval/revocation transitions use optimistic `WHERE` guards and return `409` on stale state. Password change revokes all pending password-reset tokens and cancels queued reset emails in the same transaction. Outbox cleanup additionally removes failed events and expired/long-revoked sessions, supported by migration `004_cleanup_and_review_indexes.sql`.  
**Why:** These close cross-tenant reference, self-approval, stale-review, and credential-recovery races, and keep retention bounded as data grows.  
**Alternatives considered:** Relying on frontend gating; post-hoc admin correction; leaving stale tokens/rows indefinitely.  
**Impact:** Cross-university academic references return `400` field errors; faculty authors cannot verify themselves; stale admin faculty decisions return `409`; a password change invalidates outstanding reset links. `getDb()` now shares its in-flight initialization promise, and `EXPLAIN (ANALYZE, BUFFERS)` review confirmed the main query paths are indexed while cleanup benefits from the new indexes at scale.

---

## 3. Assumptions

| Assumption | Status | If wrong |
|---|---|---|
| UIU's launch email domain is `uiu.ac.bd` | Configurable default; not institutionally verified in this build | Set `UIU_EMAIL_DOMAINS` to the official domain before launch |
| A UIU student ID can be represented as 4–24 letters, numbers, or hyphens | Implemented validation | Adjust the shared schema and admin review guidance |
| Administrators can manually validate a student ID against an authoritative record | Product decision | Integrate a roster/SSO service and reduce manual review |
| Faculty membership is a platform trust status, not an HR system integration | Implemented | Connect to an institutional staff directory |
| SMTP is acceptable for transactional email | Implemented adapter | Swap the mailer adapter for a transactional provider |
| The pilot runs on one API instance | Implemented | Move uploads to object storage and rate limits to a shared store |
| English and Bangla are the launch reading languages | Font and `lang` support present | Add locale routing and translated UI copy |
| Post bodies are Markdown, not rich HTML | Implemented with raw HTML disabled | Add a sanitised rich-text editor if required |
| Demo data is fictional | Explicit in README and seed | Never treat it as real community evidence |

---

## 4. Deferred decisions

These are intentionally **not** decided by the MVP. Each needs an owner request, a dated entry here, and a roadmap item before implementation.

1. Institutional SSO or roster integration.
2. Multi-university onboarding and cross-university discovery.
3. Object storage provider and signed-URL strategy.
4. Full-text search engine or PostgreSQL `pg_trgm` ranking.
5. Shared rate-limit store and horizontal scaling model.
6. Account deletion, anonymisation, and data-export policy.
7. AI-assisted alt text, OCR, or answer generation.
8. Follows, bookmarks, direct messages, or personalised feeds.
9. Native mobile applications.
10. Paid plans, advertising, or any monetisation.

---

## 5. Revision history

| Date | Change | Reason | Affected modules |
|---|---|---|---|
| 2026-12-04 | Initial confirmed record and engineering decisions | Project setup | Repository-wide |
| 2026-12-04 | Media privacy correction | Unattached uploads were readable by any authenticated member | `routes/media.ts`, media tests |
| 2026-12-04 | Metadata contrast correction | WCAG AA failure in supporting text | `styles/tokens.css`, design system |
| 2026-12-04 | Vite 5.4.21 pin | Duplicate Vite majors produced incompatible plugin types | `apps/web`, lockfile |
| 2026-12-05 | Production safety, origin, pagination, media, and index hardening | Audit found fail-open defaults and concurrency/performance gaps | API config, DB, migrations, routes, web pages, tests |
| 2026-12-05 | Contrast and accessible-name corrections | Lighthouse found AA contrast and label-in-name failures | tokens, header, upvote, composer, notifications |
| 2026-12-11 | Single-source Light/Dark/System theme (D-29) and durable encrypted outbox with fail-closed SMTP (D-28) | User-facing appearance and reliable verification/reset delivery | web theme/styles, API mail/outbox, migrations 003 |
| 2026-12-26 | Major dependency upgrades, aggregate health + admin diagnostics, tenant/self-verification guards, reset-token invalidation, cache/compression, cleanup indexes (D-30–D-32) | Clear audit advisories, close security gaps, harden operational exposure, and bound cleanup | API config/routes/services, migration 004, web dependencies/config, tests, docs |
