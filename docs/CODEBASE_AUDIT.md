# Qonnect — Codebase Audit

**Audit date:** 5 December 2026  
**Latest follow-up verification:** 26 December 2026  
**Workspace reviewed:** `/home/saimon/Desktop/Project/Qonnect` (local snapshot; the checkout has no `.git` metadata)  
**Architectural constraint:** Preserve the existing TypeScript modular monolith — Express 4 + `pg`/PGlite + raw parameterised SQL + `bcryptjs` + opaque database sessions + Sharp local-disk media on the API; React 18 + Vite 8 + React Router 7 + CSS Modules on the web; shared Zod 4 contracts in `packages/shared`.

---

## 1. Scope and method

The audit compared the implemented MVP with the product brief, the architecture guide, and the running code. It focused on real defects rather than stylistic preferences. Each candidate finding was checked in source, then fixed where practical and covered by a regression test where the behaviour could be exercised without inventing infrastructure.

The review deliberately rejected guide suggestions that conflict with the established architecture: Prisma, Tailwind, shadcn, R2/object storage, Argon2id, express-session, and a provider migration. Those are recorded as future decisions, not retrofitted during this pass.

---

## 2. Current verification

Verified again on 26 December 2026 after the dependency upgrades, security fixes, and optimization pass (snapshot originally recorded 5 December 2026):

| Check | Result |
|---|---|
| `npm run typecheck` | Passed for API and web |
| `npm run lint` | Passed with zero warnings |
| `npm test` | **78/78 passed across 10 suites** |
| `npm run build` | API and web passed; no Vite chunk-size warning |
| Lighthouse | Accessibility, best practices, and SEO scored 100 on the audited routes (11 December 2026 pass) |
| `npm run check` | Passed end to end on plain command using ephemeral isolated PGlite + uploads (26 December follow-up); 26 December rerun recorded in `docs/TEST_PLAN.md` |
| Dependency audit | `npm audit --omit=dev` and `npm audit`: **0 vulnerabilities** (26 December 2026) |
| Browser QA | Playwright/axe sweep plus 45-route seeded-media/runtime audit recorded in `docs/TEST_PLAN.md` §6 and §9 |
| Test database | Per-run ephemeral PGlite directory by default (earlier PostgreSQL 16 run used `postgres://qonnect@127.0.0.1:55432/qonnect`); workspace `data/pglite` untouched |
| Test uploads | Per-run ephemeral directory, removed after the run; seeded media assertions confirm all 14 full/thumb files |

**Production web bundle (26 December 2026, after React Router 7):**

- Entry chunk: **335.29 kB raw / 104.59 kB gzip**
- Largest lazy route: `PostPage` at **195.73 kB raw / 57.52 kB gzip**
- Main CSS: **57.92 kB raw / 12.16 kB gzip**
- API bundle: **253.96 kB** ESM plus source map
- Previous 644 kB entry chunk and Vite >500 kB warning remain resolved by route-level `React.lazy`; the entry grew from ~290 kB with the React Router 7 upgrade.

---

## 3. Findings and resolution status

### P0 — security, data integrity, and runtime safety

| ID | Finding | Resolution |
|---|---|---|
| AUD-001 | PostgreSQL SSL query parameters could overwrite the authoritative `ssl` options supplied to `pg.Pool`; production hosts could run without verified TLS or with a silently dropped CA. | **Fixed.** SSL parameters are stripped from the connection string, TLS is enabled for non-loopback production hosts, certificates are verified, `sslmode=no-verify`/unverified compatibility modes are rejected, and `DATABASE_SSL_CA` is supported. Covered by `hardening.test.ts`. |
| AUD-002 | Media path handling used `path.basename` without strict root containment; malformed storage keys could resolve to the upload root or its parent. | **Fixed.** `mediaPath()` rejects empty keys, `.`/`..`, separators, and NUL, then verifies the resolved path stays inside the upload root. Serving and cleanup both use it. Covered by `hardening.test.ts`. |
| AUD-003 | Tests wrote generated WebPs into the workspace `uploads/` directory, polluting local runtime state and release archives. | **Fixed.** `vitest.config.ts` selects an ephemeral per-run upload directory (and ephemeral PGlite data directory) passed to workers via `test.env`, removes both on teardown and on setup failure, and ignores `.env` database URLs; `tests/setup.ts` has a per-process fallback. |
| AUD-008 (registration) | The initial verification token was issued after the registration transaction; a token failure could leave a half-created account. | **Fixed.** Account insertion and token issuance share one transaction. |
| AUD-009 | Email-verification and password-reset tokens could be consumed twice under concurrent requests. | **Fixed.** Both flows use a conditional `UPDATE ... WHERE used_at IS NULL AND expires_at > now() RETURNING` inside the account-update transaction. Concurrent tests prove only one request succeeds. |

### P1 — correctness, concurrency, and availability

| ID | Finding | Resolution |
|---|---|---|
| AUD-004 | `/api/health` checked only the database, not media storage; orchestration could route traffic to an instance with a missing/read-only volume. | **Fixed.** Health verifies `SELECT 1` and read/write access to `UPLOAD_DIR`. |
| AUD-005 | The upload limiter (40/hour) also throttled `GET /media/:id`, so normal diagram browsing could hit 429. | **Fixed.** The media limiter skips safe reads; the general write budget still applies to uploads. |
| AUD-006 | `PATCH /posts/:id` accepted a one-character body while creation enforced per-type minimums; comment DTOs advertised editing that had no route. | **Fixed.** Shared `minimumPostBodyLength()` is enforced on create and edit; comments consistently expose `canEdit: false`. |
| AUD-007 | Several read-then-write flows (report resolution, student review, content moderation, answer acceptance, evaluations, handle updates, faculty nomination) could race concurrent operators. | **Fixed for the material paths.** Report/review/moderation transitions use conditional updates and conflict responses; acceptance locks the post row; evaluation reads are inside the transaction; handle updates map `23505` to `409`; faculty nomination rejects self/non-student accounts and uses a conditional update. Removing/hiding an accepted answer clears the post pointer. |
| AUD-009 (login) | Unknown-email logins skipped bcrypt, creating an account-enumeration timing signal. | **Fixed.** A fixed dummy hash is compared when no user exists. |
| AUD-010 | Latest-feed queries computed the popular-score subqueries unnecessarily; search treated `%`/`_` as wildcards and ignored tags; deep pages lost totals; key query patterns lacked targeted indexes. | **Fixed.** Latest queries skip the popularity expression; search escapes wildcards and includes tags; deep empty pages run one bounded count; `002_targeted_indexes.sql` adds stable pagination, unread-notification, orphan-media, tag-join, and faculty-verified indexes. |
| AUD-011 | `safeNext` in the login page accepted backslash and control-character paths. | **Fixed.** Same-origin URL resolution plus explicit rejection of backslash/control characters. |
| AUD-012 | Modal focus capture re-ran when parent callbacks changed, stealing focus while typing; background content was not inert. | **Fixed.** Mount-only focus/scroll lock with a mirrored callback ref, inert `#root`, focus-escape fallback, and focus restoration. |
| AUD-013 | Concurrent `refresh`/`login`/`logout` calls could overwrite newer session state; signed-in users had no retry path on transient failures. | **Fixed.** Auth requests use a sequence guard; protected routes expose a retryable session-unavailable state. |
| AUD-014 | `SubjectPage` and `ProfilePage` nested `<main>` inside the layout's `<main>`. | **Fixed.** Both use a neutral container inside the single page landmark. |
| AUD-015 | Explore search state could go stale when `?q=` changed from the navbar/history. | **Fixed.** The draft field mirrors the URL query. |
| AUD-016 | `PostCard` vote state ignored fresh server props after a feed refetch. | **Fixed.** Local vote state resyncs when the post id/counts change. |
| AUD-017 | Composer hard-coded “10 MB” and allowed pending files to be removed mid-upload. | **Fixed.** Copy derives from `MAX_IMAGE_BYTES`; uploading rows disable removal; the shared file validator enforces the cap. |
| AUD-018 | Frontend page URLs could request pages above `MAX_PAGE` or past the last page. | **Fixed.** A shared parser clamps to 1–500 and a hook replaces out-of-range URLs with the last valid page. |
| AUD-019 | Multiple supporting labels used sub-11px font sizes despite the design system's 11px floor. | **Fixed.** All CSS font sizes below `0.6875rem` were raised to the documented minimum. |
| AUD-020 | Production configuration tolerated typo'd booleans and unsafe flags; PGlite could be used as a silent production fallback; migration startup could race replicas. | **Fixed.** Strict boolean parsing, production `DATABASE_URL` requirement, rejection of dev email links/disabled rate limiting, `AUTO_MIGRATE=false` default in production, and advisory-locked migration transactions. |
| AUD-021 | Upload limits were independently configured in several places and could exceed the shared contract. | **Fixed.** Environment values are capped by shared `MAX_IMAGES_PER_POST` and `MAX_IMAGE_BYTES`; the composer uses the same constants. |
| AUD-022 | Partial image writes could orphan the first variant; cleanup tried to delete missing variants and warned misleadingly. | **Fixed.** Both writes are awaited; any failure removes all generated variants; `ENOENT` is treated as already clean. Tests mock each write failure. |
| AUD-023 | Orphaned unattached uploads had no safe operator workflow. | **Fixed.** `npm run cleanup:media` is dry-run by default, uses a grace period, file lock, PostgreSQL advisory transaction lock, and only selects `post_id IS NULL`. |
| AUD-024 | Lighthouse found AA contrast failures for supporting text on `paper-deep`/accent-soft surfaces, a prohibited ARIA label on the toast live region, an unlabelled upvote toggle, an unlabelled hidden file input, and mismatched accessible names on avatar/unread controls. | **Fixed.** Tokens darkened, avatar/upvote names aligned with visible text, file input labelled, unread state exposed as hidden text, toast wrapper label removed, and a valid `robots.txt` added. Lighthouse then scored 100 for accessibility, best practices, and SEO on 11 audited routes. |

### Key code references

| Control | Evidence |
|---|---|
| Production configuration guard | `apps/api/src/config.ts:123` (required `DATABASE_URL`, unsafe flags) |
| Database mode/TLS policy | `apps/api/src/db/index.ts:138`, `:194`, `:213` |
| Strict boolean parsing | `apps/api/src/config.ts:44` |
| Origin enforcement | `apps/api/src/lib/origin.ts:34` |
| Transactional token claim | `apps/api/src/routes/auth.ts:209`, `:376` |
| Media path containment | `apps/api/src/lib/images.ts:75` |
| Orphan-media command | `apps/api/package.json:12`, `apps/api/src/scripts/cleanupOrphanMedia.ts` |
| Feed/search/paging SQL | `apps/api/src/services/posts.ts:172`, `:321`, `:336` |
| Accepted-answer locking/cleanup | `apps/api/src/routes/posts.ts:458`, `:583`, `apps/api/src/routes/admin.ts:291` |
| Page parsing/clamping | `apps/web/src/lib/pageParams.ts:6`, `:16` |
| Modal focus/inert handling | `apps/web/src/components/Modal.tsx:39`, `:74` |
| Auth request ordering | `apps/web/src/auth/AuthContext.tsx:44` |
| Targeted indexes | `apps/api/migrations/002_targeted_indexes.sql`, `004_cleanup_and_review_indexes.sql` |

### 26 December 2026 follow-up findings

| ID | Finding | Resolution |
|---|---|---|
| AUD-025 | Academic subject/session validation was not bound to the authenticated viewer's university, allowing cross-tenant references in post creation. | `verifyAcademicContext` now filters by the current user's `universityId`; cross-university subject/session attempts return field errors and are covered by a posts test. |
| AUD-026 | Faculty could verify their own answers, and stale faculty review decisions could race. | Route rejects self-verification, `canFacultyVerify` hides the control for the author, and faculty approval/revocation transitions use optimistic `WHERE` guards returning `409` on stale state. |
| AUD-027 | Changing a password left outstanding password-reset tokens and queued reset emails valid. | Password change revokes all pending reset tokens and cancels queued reset emails in the same transaction; covered by the users suite. |
| AUD-028 | Public health exposed operational mail/outbox modes and counts; API responses lacked explicit cache/no-store headers; origin rejection happened after JSON parsing. | Public health is aggregate-only and rate-limited (120/min); operational detail moved to admin-only `GET /api/v1/admin/diagnostics`; API responses set `no-store`/`no-cache`/`noindex`; SPA fallback is `no-cache`; origin rejection runs before JSON parsing. |
| AUD-029 | Outbox cleanup missed failed rows and stale sessions; `getDb()` could race duplicate initialization. | Cleanup now removes failed outbox rows and expired/revoked sessions, outbox stats use one aggregate query, and `getDb()` shares its in-flight initialization promise. |
| AUD-030 | Production and dev dependency advisories remained open (5 production advisories at release), and two axe accessibility findings were reported after the upgrade sweep. | Upgraded nodemailer 10, sharp 0.35, Zod 4, React Router 7, Vite 8, Vitest 5, tsup 9, and esbuild 0.28.2; both npm audits report 0 vulnerabilities. Logo dot rendered via CSS `::before` and author links raised to a 24px minimum target; both fixed. |
| AUD-031 | Cleanup and review queries lacked supporting indexes as data grows. | Migration `004_cleanup_and_review_indexes.sql` adds account-status/created, token-expiry, and partial revoked-session indexes; `EXPLAIN` review recorded in `docs/OPTIMIZATION_LOG.md`. |
| AUD-032 | Test setup isolated uploads but not the PGlite data directory, so a fresh test run seeded the workspace `data/pglite` with media rows whose temp upload files were deleted at teardown (all 7 demo images returned 404), and a faculty self-verification test left a post owned by a seed account. Missing-media responses also inherited immutable `image/webp` headers. | **Fixed.** Tests now use a per-run ephemeral PGlite database and upload directory, ignore `.env` `DATABASE_URL` unless a non-empty shell value targets a disposable PostgreSQL DB, and clean up even when setup fails. The self-verification test deletes its seed-faculty post; demo seed media were regenerated (7 valid full+thumb WebP pairs, no orphans) and a partial seed-image write now cleans up both variants. Missing files remove staged media headers and return a `no-store` JSON 404; regression assertions cover all seeded full/thumbnail URLs and the missing-file response. |

### Documentation and release hygiene

- Updated README, changelog, security, API, architecture, database, test plan, decisions, roadmap, design, optimization, email, and UI documents to match the hardened behaviour.
- Added `docs/OPTIMIZATION_LOG.md` with measured before/after bundle sizes and query changes, plus the 26 December follow-up pass.
- Test counts, suite names, production startup expectations, and migration instructions were brought back in line with the code.

---

## 4. Residual risks and deferred work

These are accepted for the single-instance MVP or require work outside the current scope:

1. **Dependency drift.** Both `npm audit` and `npm audit --omit=dev` report 0 vulnerabilities as of 26 December 2026 after the major upgrades. Re-run the audit before every deployment; future advisories can appear.
2. **No committed browser E2E or automated accessibility suite.** Critical flows are covered by Supertest integration tests plus one-off Playwright/axe scripts outside the repository. Committing Playwright + axe to CI remains the largest test gap.
3. **No load test.** Feed query shape, migration 004 indexes, and an `EXPLAIN` review exist, but p95 latency and upload throughput at pilot scale are unmeasured.
4. **Popular feed still recomputes aggregate counts.** The latest feed no longer pays the popularity cost; popular ordering remains an expression over indexed rows. A materialised/cached score is a post-pilot option.
5. **Answer refresh loads the full post.** `getAnswerView` reuses post detail after an evaluation. It is correct but heavier than a focused answer query; deferred until data volume justifies the extra SQL.
6. **In-memory rate limiting.** Limits reset on restart and are per process. Multi-instance deployment needs a shared store or edge limiting.
7. **Local disk media.** Single-instance only; object storage is required for horizontal scaling.
8. **No MFA.** Password compromise grants full account access. TOTP/passkeys are post-MVP.
9. **Manual student-ID review.** Email ownership is verified, but identity depends on an administrator comparing the submitted ID with an authoritative record.
10. **No self-service account deletion/export.** A verified operator process and policy decision are still required.
11. **Email delivery depends on SMTP.** The code now has a durable encrypted outbox, bounded retries, dead-lettering, TLS enforcement, and fail-closed production configuration; real-provider acceptance, SPF/DKIM/DMARC, and bounce monitoring still require owner/deployment work. See `docs/EMAIL_DELIVERY_AUDIT.md` and `docs/EMAIL_DELIVERY_SETUP.md`.
12. **Cleanup is operator-scheduled.** Orphan media is not deleted automatically; run the documented command from cron/worker after a dry run.

---

## 5. Verification limitations

- No hosted PostgreSQL provider was available, so managed-cloud CA bundles and live TLS handshakes were validated through configuration-level tests rather than a real provider.
- SMTP transport/TLS, outbox retries, dead-lettering, lease recovery, payload encryption, GET-safe tokens, and template escaping are covered by integration/unit tests; a real provider relay and mailbox were not available, so real delivery is not claimed.
- Query-plan evidence comes from a small seeded PGlite database, not production-scale PostgreSQL; index benefits at volume remain to be measured.
- Reverse-proxy behaviour (`TRUST_PROXY`, forwarded headers) was verified at the middleware/config level, not behind a live Nginx/ALB.
- The checkout has no `.git` metadata, so release-diff and ignored-artifact checks rely on the working tree and `.gitignore` rather than `git status`.

---

## 6. Audit conclusion

The MVP remains the same product and architecture. The completed pass removed the critical production-safety gaps, made token consumption and key moderation transitions concurrency-safe, bounded pagination and media paths, isolated test uploads, improved session/error resilience, added route-level code splitting, and brought the documentation back in line with the implementation.

The 26 December 2026 pass closed the remaining tenant-boundary, self-verification, reset-token, health-exposure, cache-header, cleanup, index, and dependency-advisory findings, then fixed test-database isolation and restored all seeded demo media; automated tests now stand at 78/78 with both npm audits clean. The project is ready for the documented single-instance pilot deployment after the operator actions in `docs/ROADMAP.md` — SMTP credentials/DNS, hosting/TLS, backups, privacy/retention policy, and removal of demo accounts.
