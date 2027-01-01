# Qonnect Test Plan and Results

**Test strategy:** Risk-based integration testing against the real API and a real PostgreSQL-compatible database, supported by TypeScript, lint, production-build, and manual responsive QA.  
**Last updated:** 26 December 2026

---

## 1. Objectives

- Verify the critical user journeys in the product specification, not just that pages render.
- Exercise every authorization boundary from both sides: guest/member, author/non-author, student/faculty, moderator/admin.
- Prove that important database invariants survive repeated requests and failed attempts.
- Keep the feedback loop fast enough for a solo developer: one command runs typecheck, lint, integration tests, and production build.
- Treat seeded records as read-only fixtures and clean up test-created records.

---

## 2. Test levels

| Level | Tooling | Scope | Status |
|---|---|---|---|
| Type checking | TypeScript 5.7, project references | API, web, shared contracts | Automated |
| Linting | ESLint 9 flat config + TypeScript ESLint | All source and test files | Automated, zero warnings |
| API integration | Vitest 5.1.2 + Supertest 7 | Real Express app, real DB, real cookies, real image pipeline | 78 tests across 10 suites |
| Production build | tsup 9 (API), Vite 8.4.4 + `tsc -b` (web) | Bundling, type emission, asset generation | Automated |
| Manual responsive QA | Headless Chromium at 320–1600px and desktop widths | Overflow, navigation, dialogs, composer, admin, console errors | Completed — 26 December 2026 sweep recorded in §6 |
| Browser E2E automation | Not implemented (one-off Playwright scripts live outside the repo) | Playwright journeys | Known gap |
| Load/performance | Not implemented | Feed latency, concurrent writes, upload throughput | Known gap |
| Accessibility audit | axe-core 4.14.1 + manual keyboard/contrast review | Violations, focus, dialogs, labels, contrast | Completed — 26 December 2026 scan recorded in §6 |
| Dependency security | `npm audit` / `npm audit --omit=dev` | Production and dev dependency advisories | Automated — 0 vulnerabilities (26 December 2026) |

There are no mocked repositories or fake HTTP clients in the API suites. Supertest sends requests through the actual Express middleware stack; the database adapter runs the actual migrations and seed data.

---

## 3. Test environment

- Node.js 20+ (Node 22 LTS used during development).
- PostgreSQL 16 on `127.0.0.1:55432` was used for an earlier verified run. **Current default:** `vitest.config.ts` creates a throwaway per-run PGlite data directory and upload directory under the OS temp directory; both are removed after the run (and on setup failure). Tests ignore `DATABASE_URL` loaded from a checkout `.env`, so the 26 December follow-up plain `npm run check` isolated itself from the unavailable external server while leaving development `data/pglite` and `uploads/` untouched. An explicit non-empty shell `DATABASE_URL` runs the suite against that disposable PostgreSQL database instead; migrations, including `004_cleanup_and_review_indexes.sql`, apply there.
- `NODE_ENV=test`, `DISABLE_RATE_LIMIT=true`, `EXPOSE_DEV_EMAIL_LINKS=true`.
- `SEED_PASSWORD=QonnectDemo!24`.
- Vitest 5.1.2 runs test files sequentially because suites share one database.
- `tests/globalSetup.ts` applies migrations and seeds the demo community once in the isolated database/upload directories, then removes the temporary root.
- `tests/setup.ts` sets the matching test environment values before application modules read configuration.
- `tests/helpers.ts` creates uniquely named members, logs in demo accounts, and cleans up run-specific records; seeded posts created by tests are deleted explicitly so demo fixtures remain read-only.

### Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
# all four, in order:
npm run check
```

Plain `npm test` / `npm run check` needs no database setup: it uses the ephemeral PGlite directories described above. For a disposable PostgreSQL test database instead:

```bash
createdb -h 127.0.0.1 -p 55432 qonnect_test
DATABASE_URL=postgres://qonnect@127.0.0.1:55432/qonnect_test npm run check
```

The suite is designed to run against an empty disposable database. It does not truncate seed data; it creates and removes its own accounts and seeded-account posts, and uploads stay ephemeral in both modes.

---

## 4. Automated suite map

### 4.1 Health and public discovery — 6 tests

File: `apps/api/tests/health-public.test.ts`

| Test | Contract verified |
|---|---|
| Reports a live database connection | `/api/health` runs `SELECT 1`, returns aggregate status checks, and reports the adapter without operational counters |
| Returns real overview metrics and featured posts | Counts come from the database; featured posts are published |
| Exposes the complete academic structure with public slugs | Departments have slugs; sessions/subjects are present |
| Lists only published posts and honours filters, search, and pagination | Type/search/pagination and publication filtering; every seeded full image and thumbnail is served as a non-trivial WebP file |
| Returns subject detail by slug and 404 for unknown slugs | Subject read model and error status |
| Returns structured API errors for unknown endpoints | `404 NOT_FOUND` error envelope |

### 4.2 Authentication and account lifecycle — 10 tests

File: `apps/api/tests/auth.test.ts`

| Test | Contract verified |
|---|---|
| Rejects registration outside the UIU email domain | `INVALID_EMAIL_DOMAIN`; no account created |
| Applies shared password and student ID validation | Zod field errors; weak password and malformed ID rejected |
| Rejects a duplicate student ID with different capitalization | Normalisation and uniqueness |
| Confirms email, keeps the student ID private, and blocks inactive participation | Token consumption, state transition, private DTO, write gate |
| Rejects an invalid or re-used verification token | Single-use token behaviour |
| Consumes a verification token exactly once under concurrent requests | Conditional token claim and transaction isolation |
| Consumes a password-reset token exactly once under concurrent requests | Single-use reset token and password replacement |
| Logs in with generic credential errors and revokes the session on logout | No account enumeration; session revocation |
| Resets a password through the emailed token and invalidates the old one | Reset flow and session invalidation |
| Does not reveal whether a forgot-password address exists | Uniform reset response |

### 4.3 Posts, comments, and structured answers — 12 tests

File: `apps/api/tests/posts.test.ts`

| Test | Contract verified |
|---|---|
| Requires an authenticated participant to publish | Guest/pending write rejection |
| Creates a question and exposes it in feeds and detail | Create → feed → detail consistency |
| Rejects invalid post content on the server | Body/title/type rules |
| Allows only the author to edit or delete a post | Ownership and soft deletion |
| Toggles a single upvote and blocks self-upvotes | One upvote, toggle, self-vote rejection |
| Adds comments and lets moderators remove another member's comment | Comment ownership and moderation |
| Runs the full answer evaluation, verification, and acceptance flow | Incorrect-explanation requirement, faculty verification, asker acceptance |
| Edits and removes an answer only for its author | Answer ownership |
| Returns accurate totals on deep empty pages and rejects unbounded paging | Deep-page totals, page cap, disjoint pagination windows |
| Only accepts structured answers on question posts | Answer eligibility by post type |
| Rejects subjects and sessions from another university | Tenant-bound academic context on post creation |
| Never lets faculty verify their own answer | `canFacultyVerify` is false for the author; API returns `403` |

### 4.4 Image uploads and authorised delivery — 5 tests

File: `apps/api/tests/media.test.ts`

| Test | Contract verified |
|---|---|
| Requires authentication for uploads | Guest upload rejected |
| Rejects files that are not real images | Actual signature validation |
| Re-encodes accepted uploads and serves full and thumbnail WebP files | Sharp pipeline, content type, dimensions, caching; a missing file returns an uncached JSON 404 instead of immutable WebP headers |
| Attaches an owned image to a post and enforces privacy while hidden | Public vs hidden media access, owner/moderator visibility |
| Refuses to attach another member's upload | Media ownership at publish time |

### 4.5 Administration and moderation — 8 tests

File: `apps/api/tests/admin.test.ts`

| Test | Contract verified |
|---|---|
| Separates moderator and administrator access | Moderator vs admin route gates; admin-only `/admin/diagnostics` returns `403` to students |
| Approves a pending student ID and unlocks participation | Review decision, notification, permission refresh |
| Rejects a student ID with a note and keeps the account inactive | Rejection state and note |
| Nominates and then approves a faculty account with a second decision | Two-step faculty workflow |
| Records a report and resolves it privately with a note | Report lifecycle and private resolution |
| Hides, restores, and audits moderated content | Moderation state and audit entry |
| Creates departments, sessions, and subjects that immediately appear publicly | Academic CRUD and visibility |
| Writes every decision to the administrator audit trail | Audit coverage across decisions |

### 4.6 Profiles, notifications, and account security — 6 tests

File: `apps/api/tests/users.test.ts`

| Test | Contract verified |
|---|---|
| Keeps email and student ID private while showing real contribution stats | Public DTO privacy and stats |
| Updates the profile and rejects reserved, taken, or invalid values | Profile validation and handle uniqueness |
| Finds active members through people search | Search and active-only results |
| Lists a member's published answers on their public profile | Profile answer read model |
| Creates unread notifications and marks them all as read | Notification inbox and unread count |
| Changes a password only with the current password and signs in with the new one | Credential verification, session behaviour, and invalidation of an outstanding password-reset token |

### 4.7 Production hardening — 7 tests

File: `apps/api/tests/hardening.test.ts`

| Test | Contract verified |
|---|---|
| Parses only documented boolean values | Strict environment parsing; typos fail startup |
| Requires `DATABASE_URL` and safe flags in production | Production configuration guard |
| Fails closed when production mail is unconfigured or TLS is ambiguous | SMTP host/credentials/sender/key requirements; port/TLS mismatch rejection; no console fallback |
| Never falls back to PGlite in production | Database mode resolver |
| Verifies PostgreSQL TLS certificates | TLS mode, no-verify rejection, custom CA |
| Enforces the origin policy for writes | Origin/Referer/Sec-Fetch-Site matrix |
| Contains generated media paths | Traversal rejection and upload-root containment |

### 4.8 CSRF origin policy and response caching — 5 tests

File: `apps/api/tests/security.test.ts`

| Test | Contract verified |
|---|---|
| Rejects an unknown browser origin | `403` on a state-changing request |
| Accepts a configured origin and an intentional non-browser client | Development/test compatibility while allowing the real frontend |
| Keeps safe methods readable without cross-origin CORS approval | Read access does not become a CORS bypass |
| Rejects an untrusted write before parsing its body | Origin check runs ahead of JSON parsing |
| Prevents API responses from being cached or indexed | `Cache-Control: no-store`, `Pragma: no-cache`, `X-Robots-Tag: noindex` |

### 4.9 Image storage failure handling — 3 tests

File: `apps/api/tests/media-processing.test.ts`

| Test | Contract verified |
|---|---|
| Writes and removes both generated variants | Full + thumbnail lifecycle |
| Removes the main image when the thumbnail write fails | Partial-write cleanup |
| Removes the thumbnail when the main image write fails | Partial-write cleanup |

### 4.10 Email delivery and outbox — 16 tests

File: `apps/api/tests/email.test.ts`

| Test | Contract verified |
|---|---|
| Creates the pending user, hashed token, and encrypted outbox event atomically | Registration transaction cannot half-commit |
| Stores outbox payloads with authenticated encryption and rejects tampering | AES-256-GCM + row-bound AAD |
| Does not consume a token until the explicit confirmation POST | GET safety and explicit consent |
| Accepts a due event once and wipes the encrypted payload after SMTP acceptance | Payload lifecycle at acceptance |
| Retries transient 4xx failures with backoff and then accepts | Retry state machine |
| Dead-letters permanent 5xx failures and wipes token material | Permanent-failure handling |
| Recovers an expired worker lease without double-sending concurrently | Lease recovery and claim safety |
| Cancels an expired verification event instead of sending a dead link | Expiry/supersession |
| Fails an expired final-attempt lease instead of leaving it processing forever | Exhausted-lease recovery |
| Cleans up tokens only after the retention window | Retention policy |
| Enforces resend cooldown, invalidates the old token, and allows one new link | Cooldown and supersession |
| Applies the hourly account cap without enumerating accounts | Abuse cap and enumeration safety |
| Escapes template values and includes both HTML and plain-text alternatives | Template safety |
| Rejects contradictory SMTP TLS modes | 465/587/port-25 contract |
| Builds TLS-safe Nodemailer options for implicit and STARTTLS submission | Transport configuration |
| Returns a generic not-found for malformed delivery identifiers | Opaque delivery-status API |

**Total:** 78 automated integration tests across 10 suites (6 health/public + 10 auth + 12 posts + 5 media + 8 admin + 6 users + 7 hardening + 5 security + 3 media-processing + 16 email).

---

## 5. Critical journey coverage

| Product journey | Automated coverage | Manual coverage |
|---|---|---|
| Guest browses public subjects, posts, answers, comments | Health/public suite; feed/detail tests | Landing, explore, subjects, feed, post detail |
| Register with UIU email + private student ID | Auth suite | Registration form and validation states |
| Verify email; see pending review state | Auth + email suites | Verification result, explicit confirmation, invalid/reused states, onboarding banner |
| Switch Light/Dark/System and keep the choice | Not automated | Real browser: persistence, live System updates, pre-paint dark reload, storage-blocked fallback |
| Receive a verification email | Email suite (outbox/templates/TLS); real provider unproven | Registration queued state, masked address, resend cooldown, explicit confirmation |
| Admin approves/rejects ID; self-approval blocked | Admin suite | Admin student queue and controls |
| Active student reaches feed | Auth suite | Login, logout, session persistence |
| Create question with images | Posts + media suites | Composer create flow with upload |
| Submit structured answer | Posts suite | Post detail answer form |
| Comment on a post | Posts suite | Post detail comment form |
| Upvote toggles; no duplicates; self-upvote blocked | Posts suite | Feed and detail upvote controls |
| No downvote/like exists | Absent from schema, routes, and UI | Verified in UI |
| Incorrect evaluation requires explanation | Posts suite | Evaluation form in post detail |
| Answer acceptance by asker only | Posts suite | Accept/unaccept control |
| Faculty verification | Posts + admin suites | Faculty badge rendering |
| Report content; moderator resolves | Admin suite | Report dialog and admin queue |
| Notifications | Users suite | Inbox, mark read |
| Edit/delete own post | Posts suite | Composer edit and delete dialogs |
| Image privacy before/after publish | Media suite | Gallery/lightbox rendering |
| Responsive navigation | Not automated | 171-check sweep at 13 widths (320–1600px) with real rail/tablet/mobile clicks |

---

## 6. Manual QA record

**Date:** 4 December 2026  
**Browsers:** Chromium-based desktop browser and mobile viewport emulation.  
**Viewports:** 390×844 (mobile) and desktop widths from 1280 to 1600 px.

### Routes reviewed at 390×844

- Landing, login, register, verify-email, forgot-password, reset-password.
- Feed (Latest and Popular), explore, subjects, subject detail.
- Post detail with images, answers, evaluations, comments, and lightbox.
- Composer new/edit, profile, settings, notifications, onboarding, not-found.
- Admin desk (overview, student review, faculty, reports, content, academic structure, audit).

### Desktop routes reviewed

The same product routes were exercised at desktop width, including the left rail, search, account menu, composer, and admin tables.

### Interaction checks

- Composer create, edit, and delete flows were exercised against the real API.
- Image upload, preview, removal, and lightbox navigation were exercised.
- Guest write actions show sign-in guidance instead of inert controls.
- A student visiting `/admin` sees “Moderation access required”; the API also returns 403.
- No console errors were observed on reviewed routes.
- No horizontal overflow was observed at 390×844.
- Keyboard focus, Escape-to-close, focus return, and reduced-motion behaviour were spot-checked.

### UI refinement QA — 5 December 2026

- **Responsive sweep:** 11 routes × 13 widths (320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, 1600) plus admin at 1280 and 390 in both sweeps — **147 checks, zero horizontal-overflow failures** after the fixes.
- **Navigation coverage:** rail visible at 1280/1440; tablet section bar visible at 768/820/900/1024; mobile bottom bar visible at 320/360/390/430. No width range lost primary navigation.
- **Registration:** heading and document title read “Create your Qonnect account”. Department/Academic session and Password/Confirm password shared the same top and height at desktop and stacked correctly at 390px. Error text expanded below the row without breaking alignment.
- **Form accessibility:** rendered DOM exposed merged `aria-describedby` values for hints and errors, plus `aria-invalid="true"` after failed submission.
- **Feed measure:** feed centred at 780px at 1024px with the aside hidden; desktop retains the wider layout and aside.
- **Profile:** `/u/nusrat` no longer overflows at 320px; the department badge wraps inside the identity column.
- **Screenshots:** `docs/screenshots/ui-refinement/`.

### Final UI/UX validation — 11 December 2026

- **Responsive sweep:** 171/171 checks passed across 13 widths, 11 member routes, admin, public auth, search, filtered feed, and an image post, with 17 real navigation clicks and zero horizontal overflow. Boundary probes at 721, 800, 1080, and 1240px confirmed the rail/tablet/mobile handoffs.
- **Navigation clicks:** all 17 landed on the expected route through the rail, tablet bar, and mobile bar. No competing navigation systems were visible at the same width.
- **200% zoom/reflow:** 21/21 checks passed at 720×450, 640×450, and 512×384 CSS pixels across feed, post, composer, subjects, profile, notifications, and onboarding: no overflow, one visible `h1`, mobile navigation present, bottom clearance retained.
- **Reduced motion:** `matchMedia` true; 0 animated elements; 0 transitions over 0.05s; `scroll-behavior: auto`; lightbox `animation-name: none`.
- **axe-core 4.10.2:** 32 route/viewport combinations (landing, feed, explore, subjects, subject, post, composer, profile, notifications, settings, onboarding, admin at 1440/390; guest/member/admin) — **0 violations**. The earlier 19 colour-contrast incompletes were reduced to native select background images only; computed select text contrast is 5.80:1 light / 6.90:1 dark.
- **Lightbox keyboard:** real click opened the dialog with focus on Close; Tab cycled Previous → Next → Close; ArrowRight changed “1 / 2” to “2 / 2” and updated alt text; Escape closed, restored scroll lock, and returned focus to the exact opening thumbnail.
- **Composer validation:** empty submit showed Title, Subject, and Details errors together, set `aria-invalid`/`aria-describedby`, and focused `#composer-title`. Subject copy is “Choose the subject this post belongs to.”
- **Journeys:** all 15 core journeys were exercised through the real UI and API, including create/edit/delete, single/two-image upload, report resolution, and moderation.
- **Bangla typography:** a sample Bangla heading and paragraph resolved to the Noto Sans Bengali Variable stack at 16px with 1.6 line height and introduced no horizontal overflow.
- **Settings paired fields:** a targeted 13-width check found equal control tops/heights for Display name/Handle, Department/Academic session, and New/Confirm password at every two-column width; rows stack cleanly at 320–430px. Helper text stays below its control and remains in `aria-describedby`.
- **Test-data cleanup:** four test posts and their media were hard-deleted after the run; the feed was rechecked and contains no “Journey check” records.

### Theme and email validation — 11 December 2026

- **Theme QA:** 44 axe scans across 13 routes at 1440 and 390 in light and dark — **0 violations, 0 nodes**. Remaining incompletes are native select background images only; computed select text contrast is 5.80:1 light / 6.90:1 dark.
- **Theme layout:** 144/144 overflow checks across 320, 360, 375, 390, 430, 512, 640, 720, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px in both themes; zero failures, one visible `h1` per route, correct navigation mode.
- **Theme motion:** 8/8 reduced-motion checks in light and dark; no long transitions or animations, `scroll-behavior: auto`.
- **Theme behaviour:** System defaults to light, follows live OS changes both ways, and survives reload; explicit Dark persists across reload; storage-blocked pages render safely; the pre-paint bootstrap applies dark before React under OS dark.
- **Email browser flow (dark theme):** registration returned a queued state and masked `q••••••@uiu.ac.bd`; resend returned generic `202` and started the 60 s cooldown; opening a verification link made no POST; explicit confirmation succeeded once, removed the token from the URL, showed “Email confirmed,” and onboarding reflected verified email + pending ID review. Invalid tokens showed “invalid or expired”; reused tokens showed “already used” with a sign-in link.
- **Verification accessibility:** the ready and invalid states passed axe at 1440 in both themes with 0 violations and 0 incomplete results.
- **Screenshots:** 18 representative light/dark theme screenshots were captured in temporary QA storage; the existing `docs/screenshots/ui-refinement/` set remains the committed evidence.
- **Final check:** `DATABASE_URL= npm run check` — typecheck, lint, **74/74 tests across 10 suites**, and both production builds passed (exit 0).

### Post-upgrade security and browser QA — 26 December 2026

After the dependency upgrades, security fixes, migration `004_cleanup_and_review_indexes.sql`, and Logo/author-link accessibility fixes, the Playwright/axe sweep was rerun against the running dev server (Chromium, light and dark themes, `DISABLE_RATE_LIMIT=true` for the test environment only):

- **Overflow:** **156/156** route checks clean — 6 routes (landing, feed, explore, subjects, post, settings) × 13 widths (320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, 1600) × both themes — zero offenders.
- **Admin overflow:** **26/26** clean — `/admin` at the same 13 widths in both themes.
- **Axe (axe-core 4.14.1):** **50/50 scans clean, 0 violations, 0 nodes** — landing, feed, explore, subjects, post, and settings at 320, 390, 768, and 1440 plus `/admin` at 1440, each in light and dark. (The scan summary records violations; the targeted recheck after the fixes also confirmed the Logo `label-content-name-mismatch` and author-link `target-size` findings are gone.)
- **Console/CSP:** 0 console errors, 0 page errors; 3 CSP-enabled smoke routes (`/`, a two-image post, `/settings`) loaded with 0 errors and the correct title/theme.
- **Theme:** 0 theme mismatches across all overflow checks; System mode followed a live `light → dark → light` OS preference change without reload.
- **Reduced motion:** 8/8 checks passed (landing, feed, post, settings in both themes) with no long transitions and `scroll-behavior: auto`.
- **200% zoom/reflow:** 12/12 checks passed at 640×450 CSS px across landing, feed, explore, subjects, post, and settings in both themes; zero horizontal overflow.
- **Lightbox keyboard/focus:** 4/4 passed (390 and 1280, both themes): focus entered the dialog, background root was inert, Tab stayed trapped, ArrowRight advanced `1 / 2 → 2 / 2`, Escape closed it, and focus returned to the exact opening thumbnail.
- **Automated suites:** **78/78** API integration tests across 10 suites; typecheck and lint passed; API and web production builds passed with no Vite chunk warning (entry 335.29 kB raw / 104.59 kB gzip; `PostPage` 195.73 kB raw / 57.52 kB gzip; entry CSS 57.92 kB raw / 12.16 kB gzip).
- **Dependency audit:** `npm audit --omit=dev` and `npm audit` both report **0 vulnerabilities**.

### Visual and accessibility checks

- WCAG relative-luminance audit of semantic colour pairs. Metadata tokens were darkened again after Lighthouse found the `paper-deep` stats band and accent-soft composer tiles below AA; final ratios are in `docs/DESIGN_SYSTEM.md`.
- Focus-visible outlines, semantic headings, labelled controls, and dialog focus handling reviewed manually.
- Lighthouse accessibility, best practices, and SEO audits scored 100 on landing, feed, explore, subjects, subject, profile, post, notifications, settings, admin, and composer routes after the fixes.
- axe-core 4.10.2 covered the primary guest/member/admin routes at desktop and mobile (32 route/viewport combinations plus 44 theme scans) with 0 violations; the 26 December 2026 axe-core 4.14.1 sweep repeated 50 scans with 0 violations (see above). The scan is a one-off verification script, not yet a committed CI job.

### Hardening QA — 5 December 2026

- Desktop: landing, feed, explore with `?q=` navigation, subject, profile, post detail, notifications, settings, composer, and admin desk.
- Mobile: 390×844 headless Chromium screenshots of landing and feed; no horizontal overflow or missing navigation.
- Pagination: `/feed?page=9999` replaced with the last valid page and loaded real content.
- Lightbox: focus entered the dialog, background was inert, Escape closed it, and focus returned to the trigger.
- Session: guest, signed-in student, and admin states rendered correctly; `/admin` showed the moderator-required state for a student.
- Console: no uncaught errors on the reviewed routes.

---

## 7. Security and authorization test matrix

| Boundary | Expected result | Covered by |
|---|---|---|
| Guest write | `401` | Posts, media |
| Pending account write | `403 ACCOUNT_INACTIVE` | Auth suite |
| Non-author edits/deletes post | `403` | Posts suite |
| Self-upvote | `400` | Posts suite |
| Duplicate upvote | Toggle, never duplicate rows | Posts suite + PK |
| Own answer evaluation | `403` | Posts suite |
| Incorrect without explanation | Field error | Posts suite |
| Non-asker accepts | `403` | Posts suite |
| Ask user accepts own answer | `403` | Posts suite |
| Student calls faculty verify | `403` | Posts/admin suites |
| Moderator calls admin-only route | `403` | Admin suite |
| Admin self-reviews ID | `403` | Admin route guard (manual/automated path) |
| Attach foreign media | Rejected | Media suite |
| Read unattached/foreign media | `404` | Media suite |
| Read hidden post as guest | `404`/absent from feed | Posts/media suites |
| Public profile leaks email/student ID | Absent from DTO | Users suite |
| Duplicate open report | `409` | Admin suite |

---

## 8. Non-functional checks

### Build

- API bundled with tsup to ESM, Node 20 target, source maps enabled.
- Web built with `tsc -b` and Vite; assets hashed; fonts self-hosted.
- Route-level lazy loading keeps the entry chunk at about 335 kB raw / 105 kB gzip after the React Router 7 upgrade (about 290 kB / 86 kB before it); the Vite >500 kB warning remains absent. `PostPage` is about 196 kB raw / 58 kB gzip and entry CSS about 58 kB raw / 12 kB gzip.
- Production Express serves `apps/web/dist` with immutable caching for hashed assets and no-cache for HTML.
- API is externalised for native packages (`sharp`, `pg`, PGlite).

### Performance

- Feed and detail reads use aggregate subqueries instead of N+1 queries.
- Pagination caps feed results at 30, pages at 500, and admin queues at 100.
- Deep empty pages use one bounded count query to keep totals accurate.
- Session activity writes are throttled to once per 15 minutes.
- Text API responses are compressed above 1 KB; media responses are not compressed.
- `EXPLAIN (ANALYZE, BUFFERS)` was reviewed on the seeded PGlite dataset (26 December 2026); it confirms indexed access for feed/detail/notification/outbox-claim queries and motivated migration 004's cleanup/review indexes. No production-scale performance benchmark is claimed; load testing is a post-MVP task.

### Reliability

- Request timeout 30 s; headers timeout 35 s.
- Graceful shutdown closes the database pool, mail transport, and outbox worker, then forces exit after 10 s.
- Database migration runner wraps each migration in a transaction.
- Upload writes are cleaned up if the database insert fails.
- Email registration atomicity: user, token, and encrypted outbox event commit together.
- Email worker: lease recovery, bounded retries with backoff/jitter, permanent-failure dead-lettering, and payload wiping at acceptance/expiry.
- SMTP health failure reports degraded readiness without crash-looping; queued mail retries.

### Compatibility

- Node.js 20.11+.
- Modern evergreen browsers with `fetch`, ES2022, CSS custom properties, and `:focus-visible`.
- PostgreSQL 14+ or embedded PGlite.
- No native mobile app, no IE support.

---

## 9. Execution results

| Check | Result |
|---|---|
| `npm run typecheck` | Passed (26 December 2026 rerun) |
| `npm run lint` | Passed with zero warnings |
| `npm test` | **78/78 passed across 10 files** (26 December 2026 rerun) |
| `npm run build` | Passed; API and web production bundles produced; no Vite chunk warning (entry 335.29 kB raw / 104.59 kB gzip) |
| `npm run check` | Passed on plain command with ephemeral isolated PGlite + uploads (typecheck, lint, 78 tests, both builds; 26 December 2026 follow-up) |
| Dependency audit | `npm audit --omit=dev` and `npm audit`: **0 vulnerabilities** (26 December 2026) |
| Fresh database run | Passed on a new `qonnect_test` PostgreSQL database after automatic migrations and seed (earlier pass); 26 December follow-up applied all migrations including 004 on a fresh ephemeral PGlite database and confirmed dev `data/pglite`/`uploads/` were unchanged |
| Seeded media + runtime audit (26 December follow-up) | **7/7** seeded image references (14/14 full + thumbnail WebP files) valid and served; **45/45** browser routes and **55/55** rendered images loaded; **0** console/page/HTTP errors |
| Seed rebuild | 7 demo illustrations written as 14 valid WebPs (full 1600×1200, thumb 900×675); no missing or orphan files in `uploads/` |
| Manual mobile QA | Passed at 390×844 with no horizontal overflow or console errors |
| Manual desktop QA | Passed on all primary routes |
| UI refinement responsive sweep | 171/171 checks passed across 13 widths (320–1600px), 11 member routes, admin, public auth, search, filtered feed, and an image post; 17 navigation clicks; zero horizontal overflow |
| Theme responsive sweep | 144/144 checks across 16 widths in light and dark; zero overflow (11 December 2026) |
| 26 December overflow + admin sweep | **156/156** route checks and **26/26** `/admin` checks across 13 widths in both themes; zero overflow |
| 26 December axe scan (axe-core 4.14.1) | **50/50** scans, 0 violations, 0 nodes across 6 routes at 320/390/768/1440 plus `/admin` at 1440 in both themes |
| UI refinement registration/ARIA QA | Paired controls aligned; merged `aria-describedby` and `aria-invalid` confirmed in rendered DOM |
| axe accessibility scan (earlier) | 44 theme scans + 32 earlier route/viewport combinations, 0 violations/0 nodes; only native select background incompletes remain |
| 200% zoom/reflow | 21/21 checks at 720/640/512 CSS px (earlier pass) and **12/12** at 640 CSS px (26 December sweep), zero overflow |
| Reduced motion | 8/8 theme checks in light and dark; 0 animated elements, 0 transitions over 0.05s, `scroll-behavior: auto` |
| Lightbox keyboard/focus | 4/4 (26 December sweep) plus earlier checks: focus trap, arrow navigation, Escape close, scroll-lock restore, and focus return to the exact thumbnail |
| Theme System live-follow + CSP smoke | System followed live OS changes; 3/3 CSP-enabled smoke routes loaded with 0 errors/console errors |
| Settings paired-field layout | 13/13 width checks passed: equal tops/heights for all three desktop pairs, hints below controls, correct mobile stacking, no overflow |
| Email browser flow | Queued state, masked address, generic resend + cooldown, GET-safe link, one explicit confirmation, invalid/reused states |
| Real-provider email acceptance | **Not performed** — owner credentials, DNS, and mailbox required |

The 26 December 2026 verification run is the latest authoritative result for the release. If a later change modifies behaviour, rerun `npm run check` and update this table.

### Reproducing the fresh-database verification

```bash
createdb -h 127.0.0.1 -p 55432 qonnect_test
DATABASE_URL=postgres://qonnect@127.0.0.1:55432/qonnect_test npm run check
```

For the zero-setup embedded path (the default; no `DATABASE_URL` needed):

```bash
npm run check
```

The test runner ignores `DATABASE_URL` from `.env`; pass a non-empty shell `DATABASE_URL` only when intentionally targeting a disposable PostgreSQL test database. `DATABASE_URL= npm run check` remains equivalent to the default ephemeral PGlite mode.

Both prove the migrations, seed fallback, tests, and production build work without relying on the developer's existing database.

---

## 10. Exit criteria

- [x] All four post types create correctly and appear in reads.
- [x] Guest, pending, active, faculty, moderator, and admin boundaries are enforced server-side.
- [x] Student IDs and emails are absent from public responses.
- [x] Upvotes toggle and cannot duplicate or self-apply.
- [x] Incorrect evaluations require an explanation; acceptance is asker-only.
- [x] Faculty verification requires an approved faculty account.
- [x] Reports, moderation, notifications, and audit entries work end to end.
- [x] Images are validated, re-encoded, private until published, and served through authorization.
- [x] Lint, typecheck, integration tests, and production build pass.
- [x] Mobile and desktop layouts were exercised manually.
- [x] Responsive layouts were exercised at 320–1600px with zero horizontal overflow.
- [x] Light, Dark, and System appearances were exercised; persistence, live System changes, and pre-paint resolution passed.
- [x] axe-core reported 0 violations and 0 nodes across the 26 December 2026 50-scan sweep, 44 earlier theme scans, and 32 earlier route/viewport combinations.
- [x] 200% zoom/reflow and reduced-motion preferences were verified in both themes.
- [x] Email registration queues a durable event atomically; retries, dead-lettering, lease recovery, payload wiping, resend limits, GET-safe confirmation, and template escaping are covered by integration tests.
- [ ] Real-provider SMTP acceptance and SPF/DKIM/DMARC were observed with owner credentials and DNS.
- [x] `npm audit --omit=dev` and `npm audit` report 0 vulnerabilities (26 December 2026).
- [x] A new developer can follow the README to run the app.

---

## 11. Known test gaps and follow-up

1. **No Playwright browser suite.** The critical journeys are covered by API integration tests and manual/scripted browser QA. Add Playwright for registration, composer upload, lightbox, moderation, mobile navigation, and theme switching.
2. **Accessibility checks are not committed to CI.** axe-core 4.14.1 ran clean over the 26 December 50-scan sweep (and earlier 44-scan/32-combination runs), but the script lives outside the repository. Add axe to a Playwright/component suite and keep the manual contrast audit.
3. **No frontend unit tests.** Formatting helpers and markdown link handling are small but deserve coverage.
4. **No load test.** Establish feed p95 and upload throughput at pilot scale before launch.
5. **No visual-regression baseline.** Add screenshot comparison once the design stabilises.
6. **Real-provider email delivery is not proven.** SMTP, outbox, retries, TLS rules, and templates are tested with an injected delivery function and unit-level transport assertions. A real provider acceptance run still needs owner credentials, a verified sender domain, DNS records, and a controlled mailbox; see `docs/EMAIL_DELIVERY_SETUP.md`.
7. **No multi-instance test.** In-memory rate limits and local uploads are known single-instance constraints. The outbox claim query is multi-instance-safe via row locking, but concurrent-instance delivery has not been load-tested.
8. **No backup/restore rehearsal.** Perform one before public launch.
