# Changelog

All notable user-facing changes to Qonnect. Entries follow a simple release-and-milestone format.

## [Unreleased]

### Demo media, test isolation, and runtime audit — 26 December 2026

- Fixed the root cause of missing seeded illustrations: integration tests isolated their upload directory but still ran against the workspace `data/pglite`, so a fresh test-seeded database stored media rows whose files were deleted when the test run ended. Tests now default to a per-run temporary PGlite database **and** upload directory (both removed on teardown, including after setup failures). They ignore `DATABASE_URL` from `.env`; a non-empty shell `DATABASE_URL` still targets a disposable PostgreSQL database.
- Made the seed data genuinely read-only in tests: the faculty self-verification regression test now deletes the post it creates with a seed faculty account instead of leaving it in the database.
- Rebuilt the demo workspace from a clean seed: seven original illustrations produce 14 valid WebP files (1600×1200 full and 900×675 thumbnails), all seven DB media rows are attached to seeded posts, and 108 stale/orphaned old upload files were moved to an external backup and removed from `uploads/`. Seeded image generation now removes a partially written pair if either write fails.
- Missing media files now return an uncached JSON `404 NOT_FOUND` (`Content-Type: application/json`, `Cache-Control: no-store`) instead of inheriting the prepared public/immutable `image/webp` headers. Covered by the media integration suite.
- Added regression coverage asserting every seeded full image and thumbnail URL returns a non-trivial `image/webp` response, and refreshed README/audit/test-plan/architecture/API/optimization/decision notes.
- Runtime re-audit after the fixes: **78/78** tests, typecheck, lint, API build and web build pass on plain `npm run check` using the isolated PGlite test database; `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities**; browser/API sweep over **45 routes**, **7 media references** (14 full/thumbnail responses), and **55 rendered images** found 0 broken images, 0 failed requests, 0 HTTP errors, and 0 console/page errors. Dev `data/pglite` and `uploads/` timestamps were unchanged by the test run.

### Security and hardening — 26 December 2026

- Public `/api/health` now reports aggregate status only and is rate-limited to 120 requests/minute per IP; provider modes, error codes, and outbox counters moved to the admin-only `GET /api/v1/admin/diagnostics` endpoint.
- All `/api` responses default to `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`; the SPA HTML fallback uses `no-cache`, while published media keeps its explicit public cache policy.
- Academic subject and session validation is bound to the authenticated member's university, rejecting cross-tenant post creation with field errors.
- Faculty members can no longer verify their own answers: the control is hidden in `canFacultyVerify` and rejected with `403` by the API.
- Faculty approval/revocation transitions use optimistic status guards and return `409` on stale decisions.
- Changing a password now marks all outstanding password-reset tokens used and cancels queued reset emails in the same transaction.
- CSRF/origin rejection happens before JSON body parsing, so untrusted writes are refused without consuming parser work.
- Outbox cleanup now also removes failed events older than the retention window and expired or long-revoked sessions. Detailed outbox statistics use a single aggregate query.
- `getDb()` shares its in-flight initialization promise, preventing duplicate PGlite initialization or connection pools during concurrent startup.

### Dependencies — 26 December 2026

- Upgraded production dependencies: `nodemailer` 10.6.7, `sharp` 0.35.6, `zod` 4.6.7, and `react-router` 7.18.7 (replacing `react-router-dom`; imports now use `react-router`).
- Upgraded development tooling: Vite 8.4.4, `@vitejs/plugin-react` 6.3.1, Vitest 5.1.2, `tsup` 9.0.0, and root `esbuild` 0.28.2 (forcing all esbuild instances to one patched version). Removed the obsolete Vitest `minWorkers` option and updated Vite config to `import.meta.dirname`.
- `npm audit --omit=dev` and full `npm audit` now report **0 vulnerabilities** (previously 5 production advisories), closing the dependency-triage launch blocker.
- The migration to React Router 7 / Zod 4 passes typecheck, lint, all tests, and both production builds. The entry chunk increased from ~290 kB to ~335 kB raw (~105 kB gzip) because of React Router 7; no Vite chunk warning is emitted.

### Performance and cleanup — 26 December 2026

- Added `compression` with a 1 KB threshold for text responses and kept compression out of the media path.
- Added migration `004_cleanup_and_review_indexes.sql` with indexes for account-status review/counters, verification and reset-token expiry, and partial revoked-session cleanup.
- Ran `EXPLAIN (ANALYZE, BUFFERS)` over the seeded PGlite database for feed (latest, subject, popular), post detail/answers, admin queues/stats, public stats, unread notifications, outbox statistics/due claims, and cleanup queries. Indexed access was confirmed on the main read/claim paths; cleanup/index additions target the sequential scans observed on the small seeded tables. This is a query-plan review, not a production-scale benchmark.
- Removed unreferenced CSS Module classes (`buttonGhost`, `buttonDanger`, `buttonInk`, `buttonBlock`, `iconButton`, `checkboxRow`, `alertSuccess`); redundant spacing/typography tokens remain as reserved design-system scale entries.
- Accessibility follow-up: the Logo's decorative dot is rendered via `.dot::before` so its accessible name matches the visible “Qonnect” wordmark, and author links have a 24px minimum target height while keeping long-name truncation. Both issues were found by axe 4.14.1 and resolved.

### Appearance

- Added a complete **Light / Dark / System** appearance system driven by one `ThemeProvider`; the mode persists in `localStorage` under `qonnect-theme`, and System follows `prefers-color-scheme` live without a reload.
- Added an accessible three-option **Appearance** control in Settings with visible selected state, keyboard support, and a live status message.
- Added `apps/web/public/theme-init.js`, a CSP-safe external bootstrap that resolves and applies the theme before first paint, preventing a light flash on dark-theme reloads even when scripts are restricted to `'self'`.
- Rebuilt the dark palette as a deliberately designed warm-charcoal theme rather than an inversion: recalibrated surfaces, borders, accents, semantic states, shadows, and inline SVG variants across every CSS Module.
- Moved the page canvas background from `body` to `html` so the propagated theme surface is visible to accessibility tooling; darkened dark-theme avatar tones to meet 4.5:1.
- Updated `theme-color` with the resolved theme and preserved the chosen mode when storage is unavailable, falling back safely to System.
- Theme QA: **44 axe scans, 0 violations**, **144/144 horizontal-overflow checks** across 320, 360, 375, 390, 430, 512, 640, 720, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px, and **8/8 reduced-motion checks** in both themes; 18 representative screenshots captured; no console/runtime errors.

### Email delivery

- Added a durable transactional email outbox: registration/reset writes the user, hashed token, and email event in one database transaction, so an account cannot be committed without its verification message being queued.
- Added AES-256-GCM encryption for token-bearing outbox payloads, bound to the outbox row id; ciphertext is wiped as soon as SMTP accepts the message, the link is superseded/used, or the event expires or permanently fails.
- Added an in-process worker with `FOR UPDATE SKIP LOCKED` claims, lease recovery, exponential backoff plus jitter, `Retry-After` handling, bounded attempts, dead-lettering of permanent 5xx/auth/config failures, and 30-day cleanup.
- Added strict production SMTP configuration: authenticated TLS is mandatory, port 465 requires implicit TLS, port 587 requires STARTTLS, port 25 is rejected, certificates and TLS 1.2+ are enforced, and missing SMTP/HTTPS/key configuration fails startup instead of falling back to console or mock delivery.
- Added responsive, escaped HTML and plain-text verification and password-reset templates; no student ID, password, or private profile data is included.
- Made verification GET-safe: opening the link only renders a confirmation page; an explicit POST consumes the token, and the token is removed from browser history on success.
- Added per-account resend cooldown and hourly caps, serialized by a row lock; resend returns an enumeration-safe generic `202` and omits an account-specific delivery id.
- Added honest delivery states in the UI (queued, retrying, sending, accepted, failed, cancelled), masked recipient display, polling for the registration event only, and copy that distinguishes relay acceptance from inbox placement.
- Added operator commands `mail:check`, `mail:smoke`, `outbox:status`, and `outbox:retry`, plus aggregate mail/outbox status on `/api/health` and `/api/health/ready`; detailed mail/outbox diagnostics live on the admin-only `/api/v1/admin/diagnostics` endpoint.
- Documented the implementation and residual risks in `docs/EMAIL_DELIVERY_AUDIT.md`, and the owner setup/DNS/acceptance process in `docs/EMAIL_DELIVERY_SETUP.md`. **Real-provider delivery and SPF/DKIM/DMARC are not claimed** until the owner supplies credentials, DNS values, and a controlled mailbox result.

### Security and reliability

- Production now requires `DATABASE_URL`; embedded PGlite is refused in production.
- PostgreSQL TLS is enabled by default for non-loopback production hosts, certificates are verified, `sslmode=no-verify` is rejected, and `DATABASE_SSL_CA` is supported.
- Cookie-authenticated writes now require a valid `Origin`/`Referer` in production; the request host is validated before constructing the expected origin.
- Email-verification and password-reset tokens are consumed with a conditional update inside the account transaction, preventing concurrent double use.
- Registration now writes the initial verification token in the same transaction as the account, avoiding partially created accounts.
- Unknown-email logins perform a dummy bcrypt comparison to reduce account-enumeration timing differences.
- Migration startup takes a PostgreSQL advisory lock and re-checks the ledger; `AUTO_MIGRATE` defaults to false in production.
- Strict boolean environment parsing rejects typos in security-sensitive flags.
- Upload caps are bounded by the shared constants; environment values can lower but not exceed them.
- Media writes are awaited, partially written variants are removed, and generated paths are contained inside the upload root.
- Added a locked, dry-run-by-default orphan-media cleanup command that preserves attached and moderated media.
- Media downloads no longer share the upload rate-limit bucket, and `/api/health` checks upload-volume readability/writability.
- Handle updates and admin report/review/moderation transitions now map concurrency conflicts to safe responses; removing an accepted answer clears the stale pointer.
- Faculty nomination now rejects self-nomination and non-student accounts.

### Performance and frontend

- Added targeted indexes for stable feed pagination, unread notifications, orphan-media cleanup, tag discovery, and faculty-verified answer lookup.
- Latest feed queries no longer compute the popular-score subqueries; search escapes `%`/`_` and includes tags.
- Deep empty feed pages return an accurate bounded total instead of `total: 0`; page numbers are capped at 500 in shared validation and clamped in the web UI.
- Routes are lazy-loaded; the production entry chunk dropped to about 290 kB raw / 86 kB gzip, removing the previous Vite 500 kB warning. (After the 26 December React Router 7 upgrade it is ~335 kB raw / ~105 kB gzip; the warning remains absent.)
- Added an application error boundary and a retryable session-unavailable state that does not discard a signed-in user on transient failures.
- Lightbox and modal focus traps now make the background inert, handle focus escape, and avoid stealing focus on parent re-renders.
- Removed nested `<main>` landmarks and raised sub-11px text to the documented 11px floor.
- Composer image limits now use shared constants; explore search state follows the URL; vote counts refresh with server data.
- Hardened post-login redirects against backslash and control-character tricks.
- Lighthouse audits now score 100 for accessibility and best practices on the audited public and signed-in routes. Supporting-text tokens were darkened for the `paper-deep` background, icon-only profile and unread controls gained matching accessible names, the hidden composer file input gained a label, and toast live regions no longer use a prohibited ARIA label.
- Added a valid `robots.txt` that keeps account, onboarding, and moderation routes out of search results.

### UI refinement

- Registration now says “Create your Qonnect account” in the page title, heading, and login-page link.
- Paired registration fields (Department/Academic session, Password/Confirm password) share a row grid, so their controls align; guidance and errors render below the pair.
- Added a compact tablet section navigation bar for 721–1080px, where the desktop rail is hidden and the mobile bottom bar is not yet active.
- Capped the feed at a 780px reading measure when its contextual aside hides below 1240px.
- Hid the header write action at desktop and mobile widths where the rail or bottom bar already owns the primary write action.
- Shared `Field` now merges hint and error IDs into `aria-describedby` and sets `aria-invalid`, so screen readers announce guidance and validation in context.
- Profile department badges wrap at narrow widths, removing horizontal overflow at 320px.
- Settings paired fields now keep their controls aligned: helper guidance for Handle, Academic session, and New password renders below the control, while `aria-describedby` remains intact.
- Removed duplicate page-level “Write a post” actions from Feed, Subjects, and Profile; the shell and the feed prompt now own the entry point.
- Added a feed composer prompt card with one link per post type to `/new?type=…` and an All sessions filter. It links to the real composer and invents no state.
- Replaced visual-only tab fades with a shared `ScrollableTabs` chevron that appears only while tabs remain off screen and respects reduced motion.
- Profile tabs now use a named group with `aria-pressed`; panels are named regions. Post tags expose list semantics.
- The image lightbox returns focus to the exact thumbnail that opened it, including after arrow navigation.
- Composer validation now reveals every invalid field in one submit, focuses the first invalid control, and uses field-specific copy (“Choose the subject this post belongs to.”).
- Added accessible names and roles for active filters, subject filter groups, composer tag previews, registration steps, session-loading indicators, and landing feature content.
- Responsive sweep: 171 checks across 11 member routes, admin, public auth, search, filtered feed, and an image post at 13 widths (320–1600px), with 17 navigation clicks and zero horizontal overflow.

### Verification — 11 December 2026

- `npm run typecheck` — passed for API and web.
- `npm run lint` — passed with zero warnings.
- `npm test` — 74/74 passed across 10 suites, including production SMTP/TLS validation, outbox retry/dead-letter/lease recovery, encrypted payload integrity, GET-safe token handling, resend cooldown/cap, and HTML/text template escaping.
- `npm run build` — API and web passed; no Vite chunk-size warning.
- Lighthouse — accessibility, best practices, and SEO scored 100 on the audited landing, feed, explore, subjects, subject, profile, post, notifications, settings, admin, and composer routes.
- `npm run check` — passed end to end with `DATABASE_URL=` and the embedded PGlite data directory; typecheck, lint, 74/74 tests across 10 suites, and both production builds.
- Responsive sweep — 171 checks across 13 widths (320–1600px), 11 member routes, admin, public auth, search, filtered feed, and an image post; 17 navigation clicks; zero horizontal-overflow failures.
- Theme responsive sweep — 144/144 checks across 16 widths (320–1600px, including 512, 640, and 720) in both themes; zero horizontal overflow.
- axe-core 4.10.2 — 44 theme scans across 13 routes at 1440 and 390 in light and dark, **0 violations and 0 nodes**; the earlier 32-combination route audit also reported 0 violations. Remaining incompletes are native select-background tooling artifacts; computed select text contrast is 5.80:1 light / 6.90:1 dark.
- Theme behaviour — System defaults to light, follows live OS changes, survives reload; explicit Dark persists across reload; storage-blocked fallback renders safely; pre-paint theme applies under OS dark.
- Email browser flow — registration queued with a masked address, resend returned a generic `202` and started the 60-second cooldown, opening a link made no verification POST, explicit confirmation succeeded once and removed the token from the URL, and invalid/reused tokens showed distinct states in dark theme.
- 200% zoom/reflow — 21/21 checks passed at 720, 640, and 512 CSS px.
- Reduced motion — 0 animated elements, 0 transitions over 0.05s, `scroll-behavior: auto`, lightbox animation `none`; 8/8 theme checks passed in light and dark.
- Settings paired-field check — 13/13 width checks passed: equal control tops/heights at every two-column width, correct stacking at 320–430px, hints below controls, and `aria-describedby` intact.

### Verification — 26 December 2026

- `DATABASE_URL= npm run test` — **78/78 passed across 10 suites** (up from 74), including new tests for cross-university subject/session rejection, faculty self-verification prevention, pre-parse origin rejection, no-store/noindex API headers, admin diagnostics authorization, and password-change reset-token invalidation.
- `DATABASE_URL= npm run typecheck` and `DATABASE_URL= npm run lint` — passed with zero warnings after the dependency upgrades and security changes.
- `DATABASE_URL= npm run build` — API and web built; migration 004 applied cleanly; no Vite chunk warning. Entry chunk 335.29 kB raw / 104.59 kB gzip, `PostPage` 195.73 kB raw / 57.52 kB gzip, entry CSS 57.92 kB raw / 12.16 kB gzip.
- `npm audit --omit=dev` and `npm audit` — **0 vulnerabilities**.
- Browser QA after fixes — see `docs/TEST_PLAN.md` for the final recorded sweep (overflow, axe, reduced motion, 200% zoom, lightbox, CSP smoke).

### Planned

- Browser end-to-end coverage for the registration, publishing, and moderation journeys.
- Object-storage adapter for media in multi-instance deployments.
- Full-text search ranking and highlighted results.
- Account deletion/export flow after policy review.
- Shared rate-limit store and production observability.
- Committed Playwright + axe browser suite in CI (the audit scripts remain one-off verification tooling).

## [1.0.0] — 2026-12-04

First complete MVP release of Qonnect: a premium, editorial academic community for UIU students.

### Added — accounts and trust

- Registration with a UIU email address and a private, unique student ID.
- Email ownership verification with single-use, expiring links.
- Pending student-ID review by administrators, with approve/reject decisions and optional notes.
- Separate faculty nomination and approval by administrators.
- Faculty Verified status on answers, with verifier identity, timestamp, and optional note.
- Revocable server-side sessions in secure, HTTP-only cookies.
- Password reset, authenticated password change, and “sign out other sessions”.
- Account status guidance for pending, rejected, and suspended members.
- Public profiles with department, session, join date, contribution stats, posts, and answers.

### Added — publishing and community

- Four post types: Question, Discussion, Knowledge, and Image.
- Composer create, edit, and delete flows with academic subject, optional session, and tags.
- One to five images per post, validated and re-encoded to WebP.
- Image tie-in: private until published, then served through an authorised media route.
- Comments on all post types.
- One toggleable upvote per member per post; no downvotes and no likes.
- Latest and Popular feeds, with type, subject, department, session, author, and text filters.
- Explore, department, subject, and subject-detail discovery pages.
- Public profiles, people search, and profile answer lists.
- In-app notifications for answers, comments, upvotes, evaluations, acceptance, faculty verification, moderation, verification, faculty decisions, and report review.

### Added — academic Q&A

- Structured answers on question posts, separate from comments.
- Correct/incorrect evaluations, with a required written explanation for incorrect verdicts.
- One current evaluation per member per answer, updateable.
- Asker-only answer acceptance, with self-acceptance blocked.
- Answer editing and removal by the author.
- Accepted and Faculty Verified markers that are visually and semantically distinct from upvotes.

### Added — moderation and administration

- Reports for posts, comments, and answers with duplicate-open-report protection.
- Moderator hide, restore, and remove actions with required notes.
- Report resolution and dismissal with private notes.
- Live administration dashboard metrics.
- Student-ID review queue.
- Faculty nomination, approval, and revocation.
- Department, session, and subject creation.
- Administrator-only audit log.
- Content moderation entry points from posts and reports.
- Notifications to authors and reporters after moderation decisions.

### Added — design and accessibility

- Premium editorial visual language: warm paper, deep ink, one blue accent, restrained gold.
- Self-hosted Newsreader, Inter, and Noto Sans Bengali fonts.
- Desktop reading-room rail and mobile bottom navigation.
- Responsive layouts verified at 390×844 and desktop widths with no horizontal overflow.
- Accessible focus states, skip link, route focus management, keyboard-operable dialogs, and reduced-motion support.
- Safe Markdown rendering with raw HTML disabled.
- Image gallery with keyboard-operable lightbox and focus return.
- Loading skeletons, empty states, error/retry states, and toasts.
- WCAG AA contrast for normal text, including corrected muted/faint metadata tokens.

### Added — engineering and operations

- React 18 + TypeScript frontend, Express + TypeScript API, PostgreSQL schema, and embedded PGlite fallback.
- Shared Zod schemas, DTOs, constants, and validation between frontend and backend.
- Forward-only migrations, idempotent fictional demo seed, and generated academic illustrations.
- Helmet CSP, CORS allowlist, same-origin checks, rate limiting, and parameterised SQL.
- Signed-server image validation, EXIF/GPS stripping, auto-orientation, resizing, and thumbnails.
- 42 integration tests across authentication, posts, media, administration, profiles, notifications, and public discovery.
- GitHub Actions CI for install, migration, seed, typecheck, lint, tests, and build.
- Complete documentation set: product specification, design system, architecture, database, API, security, test plan, decisions, roadmap, and this changelog.

### Security

- Session tokens are random, hashed at rest, and revocable.
- Email and reset tokens are hashed, single-use, and expiring.
- Password hashes use bcrypt cost 12 by default.
- Public responses never include email or student ID.
- Unattached uploads are restricted to their owner; hidden media is limited to the owner, post author, and moderators.
- Uploaded images are re-encoded and served only through an authorised route.
- Generic login and password-reset responses reduce account enumeration.
- Development-only email links are disabled in production by default.
- Server startup ignores `AUTO_SEED` in production, and the seed CLI refuses production unless explicitly overridden.
- Rate limits protect credential flows, uploads, and general writes.

### Fixed during the 1.0.0 build

- Corrected a media privacy issue where unattached uploads could be read by other authenticated members.
- Corrected two metadata colours that measured below WCAG AA on the warm paper background.
- Resolved duplicate Vite major versions by pinning Vite 5.4.21 and regenerated the lockfile.
- Fixed image lightbox focus and navigation behaviour.
- Aligned admin role messaging so student access clearly shows “Moderation access required”.

### Verification

- `npm run typecheck` — passed.
- `npm run lint` — passed with zero warnings.
- `npm test` — 42/42 passed across 6 suites.
- `npm run build` — API and web production builds passed.
- `npm run check` — passed end to end.
- Fresh PostgreSQL database migration, seed, and full check — passed.
- Manual desktop and mobile route QA — passed.

### Known limitations

- Student IDs are reviewed manually; no institutional roster or SSO integration exists.
- No MFA, browser E2E suite, load test, or self-service account deletion.
- Media is stored on local disk; multi-instance deployment needs object storage.
- Rate limiting is in-memory per process.
- Search uses portable `ILIKE` matching.
- The web build warns about a 644 KB main chunk (184 KB gzip); route-level splitting is planned. *(Resolved in Unreleased: lazy routes, no warning; entry ~335 kB raw after the React Router 7 upgrade.)*
- `npm audit --omit=dev` reports 5 production advisories at release (1 moderate, 4 high) in nodemailer, react-router, sharp, and zod; remediation requires major-version upgrades and must be triaged before a public launch. *(Resolved 26 December 2026: both audits report 0 vulnerabilities.)*
- Demo accounts share a known password and must never be enabled on a public deployment.
