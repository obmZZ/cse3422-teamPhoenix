# Qonnect — Optimization Log

**Period:** 4–5 December 2026; refresh 26 December 2026  
**Scope:** The post-MVP audit and hardening pass, plus the 26 December security/optimization refresh. No product or architecture migration was performed.  
**Evidence rule:** Figures below are measured from this checkout. No load-test throughput, latency percentile, or capacity claim is made because no benchmark harness was run.

> **Later updates:** 11 December 2026 added the Light/Dark/System theme and durable email outbox (74 tests). The 26 December 2026 refresh upgraded dependencies, added security hardening, migration `004_cleanup_and_review_indexes.sql`, cleanup/query changes, dead CSS removal, and a clean browser QA sweep; see §8 for the current figures (78 tests, 0 audit vulnerabilities). Sections 1–7 remain the 4–5 December snapshot unless noted.

---

## 1. Summary

| Area | Before | After |
|---|---|---|
| Production web entry chunk | 644 kB raw / 184 kB gzip | **289.72 kB raw / 86.50 kB gzip** |
| Largest lazy route | n/a (single bundle) | `PostPage` 198.83 kB raw / 59.70 kB gzip |
| Main CSS | Not separately recorded | **52.31 kB raw / 10.73 kB gzip** |
| Vite >500 kB warning | Present | **Gone** |
| API integration tests | 42 across 6 suites | **57 across 9 suites** |
| API tests exercising hardening | 0 dedicated | **15** across production config, CSRF origin, and media write failure suites |
| Targeted indexes | None beyond base schema | **5** added in `002_targeted_indexes.sql` |
| Production database fallback | PGlite allowed if `DATABASE_URL` missing | **Startup refuses PGlite in production** |
| Migration startup | Every replica could attempt it | **Advisory lock + ledger re-check; opt-in in production** |
| Upload cleanup | Manual filesystem deletion only | **Locked, dry-run-by-default operator command** |
| Test media output | Wrote into workspace `uploads/` | **Ephemeral temp directory, removed after the run** |

---

## 2. Web delivery

### 2.1 Route-level code splitting

The router now loads product pages through `React.lazy`, keeping the landing page in the entry chunk for first paint. Admin, post detail, composer, explore, subjects, profile, notifications, and account pages are separate chunks.

**Measured production build:**

```text
dist/assets/index-D2WmCQgB.css       52.31 kB │ gzip: 10.73 kB
dist/assets/PostPage-DkAzMraS.js    198.83 kB │ gzip: 59.70 kB
dist/assets/index-BH0nr5Wz.js       289.72 kB │ gzip: 86.50 kB
✓ built in 4.75s
```

**Before:** the 1.0.0 build emitted a 644 kB entry chunk (184 kB gzip) and Vite's >500 kB warning.  
**After:** the entry chunk is 55% smaller by raw bytes (289.72 kB) and 53% smaller by gzip bytes (86.50 kB), and the warning is absent. Hash filenames change between builds, so treat these as the measurement from this run rather than permanent names.

No compression plugin or manual chunking was added. The improvement comes from splitting the existing app at route boundaries.

### 2.2 Frontend state and accessibility fixes

- `PostCard` resynchronises local vote state when fresh server data arrives, so a feed refetch cannot leave a stale count.
- Explore's search field mirrors `?q=` when navigation changes the URL.
- Page numbers are parsed centrally and clamped to 1–500; an out-of-range URL is replaced with the last valid page after the feed responds.
- Auth requests use a sequence guard so a late `refresh` cannot overwrite a newer `login` or `logout`.
- Protected routes show a retryable session-unavailable state for transient network failures instead of treating the user as signed out.
- `Modal` traps focus only on mount, mirrors its callback through a ref, marks `#root` inert, restores focus, and handles focus escape. Parent re-renders no longer steal focus.
- The lightbox keeps keyboard focus inside the dialog and restores it on close.
- Nested `<main>` landmarks in `SubjectPage` and `ProfilePage` were removed.
- All CSS font sizes below the documented `0.6875rem` (11px) floor were raised to it.
- `safeNext` rejects backslash and control-character redirect targets.
- The composer derives its size copy and validation from `MAX_IMAGE_BYTES`, and uploading rows cannot be removed mid-write.
- Supporting-text tokens were darkened so metadata remains AA on the `paper-deep` stats band and accent-soft composer tiles.
- The avatar link's accessible name now includes the visible initials, the upvote toggle's label includes its visible count/word, the hidden composer file input has a label, unread notifications expose hidden text instead of an ARIA label on a plain span, the toast live region no longer uses a prohibited label, and a valid `robots.txt` keeps account/moderation routes out of search results.

Lighthouse was run on the landing, feed, explore, subjects, subject, profile, post, notifications, settings, admin, and composer routes: accessibility, best practices, and SEO scored 100 on the audited routes after these changes.

---

## 3. API and database

### 3.1 Feed and search queries

| Change | Effect |
|---|---|
| Latest feed omits popular-score subqueries | Fewer aggregate evaluations per feed row when sorting by newest |
| `COUNT(*) OVER()` retained for totals | One statement still returns rows and total count |
| Deep empty pages run one bounded `COUNT(*)` | Accurate `total`/`totalPages` instead of a misleading zero |
| `%` and `_` escaped in `ILIKE` | User input is treated literally, not as wildcards |
| Tag text included in search | Searches can match subject/tag terms alongside title, body, subject, and author |
| `page` capped at 500 in shared validation | Prevents unbounded offsets; the web client also clamps |
| Popular expression only evaluated for `sort=popular` | Latest ordering avoids unnecessary arithmetic and subqueries |

No query benchmark was run. These are query-shape improvements verified by integration tests, not measured speedups.

### 3.2 Targeted indexes

`apps/api/migrations/002_targeted_indexes.sql` adds:

1. `idx_posts_feed_latest_id` — `(status, created_at DESC, id DESC)` for stable latest-feed paging.
2. `idx_notifications_unread` — partial index for the unread badge and inbox.
3. `idx_media_unattached_created` — partial index for orphan-media scans.
4. `idx_post_tags_tag` — `(tag_id, post_id)` for tag discovery joins.
5. `idx_answers_post_verified` — partial index for the faculty-verified badge.

All are `CREATE INDEX IF NOT EXISTS`, so replaying the migration is safe. The migration ledger still records each file once.

### 3.3 Write-path efficiency and correctness

- Registration creates the account and its initial verification token in one transaction.
- Verification and reset tokens are claimed with a conditional `UPDATE ... RETURNING` inside the account transaction, so a concurrent second request cannot reuse a token.
- Answer evaluation reads the previous verdict with `FOR UPDATE` inside the same transaction as the upsert and notification, removing a notification race.
- Answer acceptance locks the post row before toggling `accepted_answer_id`, so two accept requests cannot interleave.
- Report resolution, student review, content moderation, and handle updates use conditional transitions or map unique violations to `409` instead of returning a misleading success.
- Faculty nomination rejects self-nomination and non-student accounts.
- Removing, hiding, or deleting an accepted answer clears the post pointer.
- Login performs a dummy bcrypt comparison for unknown emails to reduce timing-based account enumeration.
- Academic create operations write their audit row in the same transaction as the entity.

---

## 4. Security and operations

| Control | Change |
|---|---|
| Production database | `DATABASE_URL` is mandatory; PGlite is refused |
| PostgreSQL TLS | Enabled for non-loopback production hosts; certificates verified; `sslmode=no-verify` rejected; `DATABASE_SSL_CA` supported |
| Connection string | SSL query parameters stripped so they cannot override the authoritative `ssl` options |
| CSRF | Production writes require `Origin`/`Referer`; `Sec-Fetch-Site: cross-site` always rejected; expected origin built from a validated `Host` |
| Environment parsing | Strict booleans; typos in security flags fail startup |
| Production flags | `EXPOSE_DEV_EMAIL_LINKS` and `DISABLE_RATE_LIMIT` must be false |
| Migrations | Transactional, PostgreSQL advisory lock, ledger re-check, `AUTO_MIGRATE=false` default in production |
| Upload limits | Shared caps cannot be raised by environment configuration |
| Media paths | Strict root containment shared by serving and cleanup |
| Partial writes | Both variants awaited; any failure removes all generated files |
| Health | Checks database and upload-volume read/write readiness |
| Media reads | Skipped by the upload rate limiter |
| Orphan media | Dry-run-by-default command with grace period, file lock, and PostgreSQL advisory transaction lock |

These controls are covered by `apps/api/tests/hardening.test.ts`, `security.test.ts`, and `media-processing.test.ts`.

---

## 5. Testing and build verification

| Command | Result |
|---|---|
| `npm run typecheck` | Passed for API and web |
| `npm run lint` | Passed with zero warnings |
| `npm test` | **57/57 passed across 9 suites** |
| `npm run build` | API and web passed; no Vite chunk-size warning |
| `npm run check` | Passed end to end |

New coverage added in this pass:

- Strict boolean parsing and production configuration guards.
- Production database mode and verified TLS policy.
- Origin/Referer/Sec-Fetch-Site matrix.
- Concurrent verification and reset token consumption.
- Deep-page totals, page cap, and disjoint pagination windows.
- Media path traversal and root containment.
- Successful image write and both partial-write failure directions.
- Handle-race conflict mapping.
- Post edit minimum-body enforcement.
- Tag search and literal wildcard handling.

Tests now use both an ephemeral `UPLOAD_DIR` and an ephemeral `PGLITE_DATA_DIR` created per run by `vitest.config.ts`, passed consistently to the global setup and workers, and deleted after the run (including on setup failure). The runner ignores a `DATABASE_URL` loaded from a checkout `.env`; only a non-empty shell `DATABASE_URL` targets that disposable PostgreSQL database. This keeps the workspace `uploads/` and `data/pglite` untouched and makes parallel checkouts safe.

---

## 6. What was deliberately not changed

- No Prisma, Drizzle, Tailwind, shadcn, Argon2id, express-session, JWT, R2/S3, or provider migration.
- No database schema redesign; the only schema change is additive indexes.
- No redesign, copy rewrite, or new product surface.
- No fake performance numbers, analytics, or seeded activity.
- No claim that local-disk media or in-memory rate limiting supports multiple instances.

---

## 7. Follow-up measurements still needed

1. Feed p95 latency and query plans against a production-sized data set.
2. Upload throughput and Sharp CPU cost under concurrent requests.
3. Lighthouse/Core Web Vitals on a throttled mobile connection.
4. Load-test behaviour of the in-memory limiter and session lookup.
5. PostgreSQL `EXPLAIN ANALYZE` review for popular ordering and search before data volume grows.

These are roadmap items, not completed work, and no numbers are asserted for them here.

---

## 8. 26 December 2026 security and optimization refresh

### 8.1 Measured results

| Area | Before (11 December snapshot) | After (26 December 2026) |
|---|---|---|
| `npm audit --omit=dev` / `npm audit` | 5 production advisories (1 moderate, 4 high) | **0 / 0 vulnerabilities** |
| Production dependencies | nodemailer 7-era, sharp 0.33-era, zod 3, react-router-dom 6 | nodemailer 10.6.7, sharp 0.35.6, zod 4.6.7, react-router 7.18.7 |
| Build tooling | Vite 5-era, Vitest 2-era, tsup 8-era | Vite 8.4.4, `@vitejs/plugin-react` 6.3.1, Vitest 5.1.2, tsup 9.0.0, esbuild 0.28.2 (root override) |
| Web entry chunk | 293.06 kB raw / 87.64 kB gzip | 335.29 kB raw / 104.59 kB gzip (React Router 7 adds size; no Vite warning) |
| Largest lazy route (`PostPage`) | 198.86 kB raw / 59.71 kB gzip | 195.73 kB raw / 57.52 kB gzip |
| Entry CSS | 59.74 kB raw / 12.19 kB gzip | 57.92 kB raw / 12.16 kB gzip |
| API bundle | not recorded in this log | 253.96 kB ESM (+ source map) |
| API integration tests | 74 across 10 suites | **78 across 10 suites** |
| Browser QA | 44 axe / 144 overflow + 171 earlier | **50 axe scans (0 violations)**, **156 route + 26 admin overflow checks**, 8 motion, 12 zoom, 4 lightbox, 1 System, 3 CSP smoke |

Production build command: `npm run build`; API tsup build succeeded in 74 ms and web Vite 8 build in 1.05 s (26 December follow-up). No chunk-size warning was emitted. The bundle growth is attributable to the required React Router 7 security upgrade; no new UI library was introduced.

### 8.2 Database and query review

- Ran `EXPLAIN (ANALYZE, BUFFERS)` against a local seeded PGlite copy (`/tmp/opencode/qonnect-explain-data`) for feed latest/subject/popular, post detail/answers, admin students/stats, public stats, unread notification count, outbox stats/claim, and token/session cleanup. The database is tiny (13 posts, 9 users, small outbox/token tables) and PGlite reports sequential-scan cost with `enable_seqscan` effectively disabled in this environment, so this is a query-shape check, not a performance benchmark.
- Feed latest page 1 executed in ~18 ms cold (one-time compile/read) and ~4.5 ms on page 2; subject filter ~1.4 ms; popular ~11 ms; post detail ~1.1 ms and answers ~2.3 ms; admin/public stats ~0.8/0.4 ms; unread notifications ~0.2 ms; outbox due claim ~0.7 ms. Primary-key, feed, comment/answer, unread-notification, and outbox index scans were chosen on the main paths.
- Cleanup queries (`DELETE` token/session retention and outbox stats) scanned small tables sequentially. To keep them bounded as data grows, migration `004_cleanup_and_review_indexes.sql` adds:
  - `idx_users_account_status_created (account_status, created_at)` for review queue filters/sorting and status counters;
  - `idx_email_tokens_expiry (expires_at)` and `idx_reset_tokens_expiry (expires_at)` for 30-day token retention deletes;
  - partial `idx_auth_sessions_revoked (revoked_at) WHERE revoked_at IS NOT NULL` to pair with the existing expiry index for session cleanup.
- `getOutboxStats` was consolidated into one aggregate query; cleanup now also deletes failed outbox rows and expired/revoked sessions.
- `getDb()` shares its in-flight initialization promise so concurrent startup/test requests cannot initialize PGlite or a pool twice.
- All new indexes are additive and idempotent (`IF NOT EXISTS`); no table or API contract changed. The migration applied cleanly on the existing dev database during the test run.

### 8.3 API delivery and security changes with performance impact

- Global API response headers set `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`; the SPA fallback is `Cache-Control: no-cache`, while hashed assets keep immutable caching and published media keeps its explicit public cache policy. This reduces accidental shared-cache retention and indexing of session data.
- Added `compression` with a 1 KB threshold for text responses; media is not compressed. This lowers text transfer size without adding CPU cost to already-compressed WebP/JPEG responses.
- Public `/api/health` now returns aggregate status only and is limited to 120 requests/minute per IP; detailed mail/outbox diagnostics moved to admin-only `GET /api/v1/admin/diagnostics`. This trims the public payload and removes an unauthenticated operational probe.
- Origin/CSRF rejection now runs before JSON body parsing, avoiding parser work for untrusted writes.
- Tenant-bound academic context validation, faculty self-verification blocking, optimistic guarded faculty transitions (`409` on stale state), and password-change reset-token cancellation/queued-email cancellation close authorization and state-integrity gaps.
- Outbox cleanup (failed rows, expired/revoked sessions) and token indexes keep retention jobs from becoming unbounded scans.
- Media 404 responses now strip staged `Content-Type`/`Cache-Control`/`ETag`/`Content-Length` headers before sending JSON, so missing files are `application/json` with `Cache-Control: no-store` rather than being cacheable as immutable WebP. The file-serving happy path keeps its documented public immutable / private no-store policy.
- Regression checks cover all seeded full and thumbnail media URLs through the real media route, preventing a repeat of the missing-demo-image failure mode.

### 8.4 Frontend cleanup

- Removed seven unreferenced CSS Module classes (`buttonGhost`, `buttonDanger`, `buttonInk`, `buttonBlock`, `iconButton`, `checkboxRow`, `alertSuccess`) after a full class-reference scan. Dynamic `avatar_*`/`badge_*` classes were verified as generated names and retained.
- Reserved spacing/type/semantic tokens with no current consumer were kept and documented in `docs/DESIGN_SYSTEM.md` as scale/theme API rather than dead component CSS.
- Accessibility fixes from the post-upgrade axe run: Logo decorative dot moved to `.dot::before` (visible text and accessible name now both “Qonnect”) and author links raised to a 24px minimum target height while keeping ellipsis truncation. Authored CSS changes are in `Logo.module.css`, `Logo.tsx`, and `ui.module.css`.

### 8.5 Final verification for this refresh

- Plain `npm run check` (no `DATABASE_URL=`) — typecheck, lint, **78/78** tests across 10 suites on an ephemeral PGlite + upload directory, and both production builds pass; workspace `data/pglite` mtime and `uploads/` file count (14) remain unchanged before/after. See `docs/TEST_PLAN.md` §9.
- `npm audit --omit=dev` and `npm audit` — 0 vulnerabilities.
- Browser sweep (`/tmp/opencode/qonnect-qa/qa.mjs`, Chromium/Playwright Core 1.66.1 + axe-core 4.14.1): 156 route + 26 admin overflow checks, 50 axe scans, 8 reduced-motion, 12 zoom, 4 lightbox, 1 System live-follow, 3 CSP smoke checks — zero failures, zero console errors.
- Seeded-media/runtime sweep (`/tmp/opencode/qonnect-qa/images-runtime.mjs`): 7/7 seeded media references valid in the database, 14/14 full + thumbnail WebP responses checked (1600×1200 / 900×675, non-trivial sizes), 45 browser routes, 55 rendered `<img>` elements all loaded with non-zero natural dimensions and alt text, 0 failed same-origin requests (excluding intentional navigation aborts), 0 HTTP ≥400, 0 console/page errors.

**Not claimed:** no production-scale throughput, p95 latency, or capacity figure; no real-provider email delivery test (owner credentials/DNS/mailbox still required); no committed CI browser suite.
