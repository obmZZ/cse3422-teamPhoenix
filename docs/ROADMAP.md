# Qonnect Roadmap

**Current release:** 1.0.0 — implemented MVP  
**Delivery model:** One human developer assisted by an AI coding agent. Scope stays deliberately narrow; operational maturity comes before growth features.  
**Last updated:** 26 December 2026

---

## 1. Status at a glance

| Area | Status |
|---|---|
| Product scope and decision record | Complete |
| Design system and responsive UI | Complete |
| Authentication, student review, faculty workflow | Complete |
| Posts, comments, upvotes, answers, evaluations, acceptance | Complete |
| Image upload, validation, privacy-aware delivery | Complete |
| Reports, moderation, notifications, audit | Complete |
| Public discovery and subject structure | Complete |
| API, database, architecture, security, test documentation | Complete |
| Typecheck, lint, 78 integration tests, production build | Passing |
| Dependency audit (`npm audit` and `--omit=dev`) | Clean — 0 vulnerabilities (26 December 2026) |
| Light / Dark / System appearance and theme QA | Complete |
| Durable encrypted email outbox and production SMTP enforcement | Complete |
| Security review and performance optimization pass (26 December 2026) | Complete |
| Manual desktop and mobile QA | Complete |
| Public launch | Pending owner/operator actions (SMTP credentials/DNS, hosting, privacy review, backups) |

The MVP is feature-complete for the agreed scope. The remaining work is launch readiness and post-pilot hardening, not missing core screens.

---

## 2. Delivery phases

### Phase 0 — Repository audit and product decisions

**Status:** Complete  
**Owner:** Project owner + AI agent  
**Dependencies:** Authoritative build brief

- [x] Audit repository and confirm the confirmed product decision record.
- [x] Record launch scope, registration, engagement, Q&A, image, technology, visual, delivery, and extensibility decisions.
- [x] Define the UIU email and manual student-ID validation path.
- [x] Document the verification workflow and commands.

**Deliverables:** `docs/DECISIONS.md`, initial roadmap, architecture outline, verification workflow.

### Phase 1 — Foundation

**Status:** Complete  
**Owner:** AI agent, reviewed by project owner  
**Dependencies:** Node 20+, PostgreSQL or PGlite

- [x] npm workspace monorepo (`apps/api`, `apps/web`, `packages/shared`).
- [x] Shared constants, DTOs, and Zod schemas.
- [x] PostgreSQL schema, forward-only migrations, PGlite fallback.
- [x] Configuration validation and environment documentation.
- [x] Express bootstrap, security middleware, error format, session attachment.
- [x] Typed fetch client, auth context, resource hook, and route shell.

**Deliverables:** runnable API and web skeleton, migration runner, seed scaffold.

### Phase 2 — Product definition and design system

**Status:** Complete  
**Owner:** AI agent, art direction approved by project owner  
**Dependencies:** Phase 0 decisions

- [x] Product specification: personas, permissions, content model, journeys, non-goals.
- [x] Premium editorial art direction: warm paper, ink, one blue accent, restrained gold.
- [x] Self-hosted Newsreader, Inter, and Noto Sans Bengali.
- [x] Semantic colour, type, spacing, radius, shadow, and layout tokens.
- [x] Accessible primitives, focus states, reduced motion, skip link.
- [x] Responsive desktop rail and mobile bottom navigation.
- [x] Contrast audit and correction of two metadata tokens.

**Deliverables:** `docs/PRODUCT_SPEC.md`, `docs/DESIGN_SYSTEM.md`, complete design foundation.

### Phase 3 — Accounts, identity, and trust

**Status:** Complete  
**Owner:** AI agent  
**Dependencies:** Phase 1 schema and mail adapter

- [x] UIU email-domain allowlist in configuration.
- [x] Registration with private, normalised, unique student ID.
- [x] Hashed, single-use, expiring email verification tokens.
- [x] Pending student-ID review and admin approve/reject.
- [x] Separate faculty nomination and approval.
- [x] Revocable server-side sessions, password reset, session revocation.
- [x] Server-side account-status gates.
- [x] Login/reset enumeration resistance.

**Deliverables:** auth routes, session middleware, admin review queue, auth tests.

### Phase 4 — Publishing and social engagement

**Status:** Complete  
**Owner:** AI agent  
**Dependencies:** Phase 3 active-account flow

- [x] Four post types with shared validation.
- [x] Composer create/edit/delete with academic context and tags.
- [x] One-to-five image attachments with per-file upload.
- [x] Comments on all post types.
- [x] Upvote-only toggle with database uniqueness.
- [x] Latest/popular feeds, filters, search, pagination.
- [x] Public profiles, contribution stats, people search.
- [x] In-app notifications.

**Deliverables:** composer, feed, explore, subjects, post detail, profiles, notification inbox.

### Phase 5 — Academic Q&A

**Status:** Complete  
**Owner:** AI agent  
**Dependencies:** Phase 4 question posts and active members

- [x] Structured answers separate from comments.
- [x] Correct/incorrect evaluations with required explanation for incorrect.
- [x] One evaluation per evaluator/answer, updateable.
- [x] Asker-only acceptance, never own answer.
- [x] Approved-faculty verification with identity, timestamp, and note.
- [x] Accepted answer reference cleared when the answer is deleted, hidden, or removed.
- [x] Answer editing/removal by author.

**Deliverables:** post detail answer workflow, trust markers, Q&A tests.

### Phase 6 — Moderation and administration

**Status:** Complete  
**Owner:** AI agent  
**Dependencies:** Phase 3 roles and Phase 4 content

- [x] Reports for posts, comments, and answers with duplicate protection.
- [x] Moderator hide/restore/remove with required note.
- [x] Report resolution/dismissal and private notes.
- [x] Live dashboard metrics.
- [x] Student review, faculty management, academic CRUD.
- [x] Administrator-only audit log.
- [x] Notifications for moderation and account decisions.
- [x] Content moderation accessible from post and report contexts.

**Deliverables:** admin desk, moderation routes, audit trail, admin tests.

### Phase 7 — Hardening and quality

**Status:** Complete  
**Owner:** AI agent + project owner acceptance  
**Dependencies:** All feature phases

- [x] Helmet CSP, CORS allowlist, production origin enforcement, rate limiting.
- [x] Image signature validation, re-encode, EXIF strip, private delivery.
- [x] Media privacy fix for unattached uploads.
- [x] Shared schema validation on all write paths.
- [x] Production configuration guards: required `DATABASE_URL`, verified PostgreSQL TLS, strict booleans, safe flags.
- [x] Transactional token consumption and registration; advisory-locked migrations.
- [x] Partial image-write cleanup, root-contained media paths, and locked orphan-media cleanup.
- [x] Targeted feed, notification, tag, media, and verified-answer indexes.
- [x] Route-level bundle splitting and page-bound clamping.
- [x] Integration tests for auth, posts, media, admin, users, public, production config, origins, media failures, and email delivery.
- [x] Mobile and desktop route QA; composer create/edit/delete exercised.
- [x] Light / Dark / System themes across every route, persisted with live System support and pre-paint resolution.
- [x] Durable encrypted outbox with retries, dead-lettering, lease recovery, and GET-safe token confirmation.
- [x] Typecheck, lint, 78 tests, and production build pass end to end.
- [x] CI workflow for GitHub Actions.
- [x] Documentation set completed, including the UI/UX audit, email audit, implementation log, and test plan.
- [x] 26 December security and optimization pass: aggregate-only public health with admin diagnostics, tenant-bound academic context, faculty self-verification block, guarded faculty transitions, password-change reset-token cancellation, no-store/noindex API caching, compression, expanded cleanup, shared DB initialization, migration 004 indexes, and dead CSS removal.
- [x] Dependency major-version upgrades (nodemailer 10, sharp 0.35, Zod 4, React Router 7, Vite 8, Vitest 5, tsup 9, esbuild 0.28.2) with both npm audits at 0 vulnerabilities.
- [x] Post-upgrade Playwright/axe sweep across 320–1600px in both themes, including `/admin` overflow, reduced motion, 200% zoom, lightbox keyboard/focus, and CSP smoke checks.

**Deliverables:** `docs/SECURITY.md`, `docs/TEST_PLAN.md`, CI workflow, passing release checks.

### Phase 8 — Launch readiness

**Status:** In progress — owner/operator actions  
**Owner:** Project owner / deployment operator  
**Dependencies:** Hosting, domain, SMTP, policy review

- [ ] Choose production host and PostgreSQL plan.
- [ ] Configure HTTPS, `WEB_ORIGIN`, `API_PUBLIC_ORIGIN`, `CORS_ORIGINS`, and `TRUST_PROXY`.
- [ ] Configure SMTP with SPF/DKIM/DMARC; test verification and reset delivery.
- [ ] Set `EXPOSE_DEV_EMAIL_LINKS=false`, `DISABLE_RATE_LIMIT=false`, `AUTO_SEED=false`, and keep `AUTO_MIGRATE=false` for controlled releases.
- [ ] Verify `DATABASE_URL` uses verified TLS (`sslmode=verify-full` or a `DATABASE_SSL_CA` bundle) and that `sslmode=no-verify` is absent.
- [ ] Provision persistent media storage and a backup schedule for database + uploads.
- [ ] Schedule `npm run cleanup:media` after a successful dry run.
- [ ] Review and publish privacy notice, retention schedule, and account-deletion process.
- [ ] Establish administrator accounts, on-call contact, and a security mailbox.
- [ ] Run `npm run check` on the release commit.
- [ ] Perform one backup/restore rehearsal.
- [ ] Seed academic structure and invite the first cohort.

**Exit gate:** a new developer can set up the project from the README; the deployed app supports the agreed core journeys; the owner can explain the architecture and each major business rule.

---

## 3. Before public launch

These are launch blockers where the MVP depends on an external decision or operational setup.

| Priority | Item | Why it blocks launch | Dependency | Owner |
|---:|---|---|---|---|
| P0 | Production SMTP and sender authentication | Registration and reset are unusable without email delivery | Mail provider, domain DNS | Operator |
| P0 | HTTPS and correct origin/proxy configuration | Secure cookies, CSRF checks, and links depend on it | Hosting | Operator |
| P0 | Database and upload backups | Data loss would be unrecoverable | Hosting/storage | Operator |
| P0 | Privacy notice and deletion process | Student data is collected; users need clear terms and a removal path | Policy/legal review | Owner |
| P0 | Remove demo accounts from public deployment | Seeded accounts share a known password | Deployment runbook | Operator |
| P0 | Administrator account review | Admins can review IDs and moderate content | Operational policy | Owner |
| P2 | Re-run dependency audit before release | Advisories can appear after the clean 26 December 2026 pass | Engineering time | Developer |
| P1 | Backup/restore rehearsal | A backup that has never been restored is unproven | Production-like environment | Operator |
| P1 | Rate-limit proxy configuration | Wrong `TRUST_PROXY` breaks limits or lets clients spoof IPs | Hosting topology | Operator |
| P1 | Content seed for real subjects | Empty academic structure makes onboarding confusing | Academic data entry | Owner |

---

## 4. Post-MVP backlog

### P1 — Pilot hardening (next)

1. **Playwright critical journeys.** Registration → verification → admin approval → post with image → answer → moderation. This closes the largest test gap.
2. **Automated accessibility checks.** axe-core in browser tests; keep manual contrast and keyboard review.
3. **Object storage adapter.** Move media behind an interface and support S3-compatible storage for multi-instance deployment.
4. **Observability.** Structured JSON logs, request IDs, error tracking, and database slow-query alerts.
5. **Shared rate-limit store.** Redis or edge limiting for multi-instance deployments.
6. **Account deletion and export.** Verified request flow; decide between cascade deletion and content anonymisation.
7. **Email operations.** Bounce/complaint webhooks, suppression list, and provider-level delivery analytics; outbox state and safe error codes are already exposed.
8. **Search quality.** PostgreSQL full-text or `pg_trgm` ranking, with highlighted results and query analytics.
9. **Dependency cadence.** Monthly `npm audit`, upgrade window, and a documented rollback path.

### P2 — Community growth

1. **Institutional roster or SSO integration.** Replace manual student-ID review with an authoritative check where the university permits it.
2. **Multi-university onboarding.** Activate the university-scoped schema for a second tenant without cross-tenant discovery.
3. **Bookmarks and saved subjects.** Personal study shelf; requires a new table and profile surface.
4. **Follows and a Following feed.** Only after follow functionality, moderation implications, and notification volume are designed.
5. **Moderation tooling improvements.** Duplicate report grouping, moderator assignment, appeal notes, and bulk actions.
6. **Faculty directory.** Public, approved faculty context and subject expertise, with privacy controls.
7. **Bangla UI localisation.** Translate chrome and validation copy; content already renders in Noto Sans Bengali.
8. **AI-assisted alt text or OCR.** Opt-in only, with clear data handling and human review. Not required for the core product.
9. **Performance profiling.** Feed p95, image throughput, and database index review at pilot scale.
10. **Visual regression baselines.** Screenshot comparison for the design system and key pages.

### Explicitly deferred

These remain outside the agreed product direction and require an owner decision before work starts:

- Video, reels, livestreaming, or audio posts.
- Direct messaging, group chat, or calls.
- Payments, ads, subscriptions, or monetisation.
- Downvotes, likes, or reaction collections.
- Native mobile apps.
- AI-generated answers presented as verified academic content.
- Microservices, event streaming, or a separate search cluster.

---

## 5. Known issues and limitations

| Item | Impact | Current mitigation | Follow-up |
|---|---|---|---|
| Manual student-ID review | Admin workload; identity is not roster-verified | Email verification, unique ID, admin decision, audit | SSO/roster integration |
| No MFA | Password compromise grants full access | bcrypt, rate limits, generic errors, session revocation | TOTP/passkeys |
| Local media storage | Single-instance only | Persistent volume and backup requirement documented | Object storage adapter |
| In-memory rate limits | Per-process and reset on restart | Conservative limits; proxy guidance | Shared store |
| `ILIKE` search | Slower at large scale; no ranking | Pagination and indexed filters | Full-text search |
| No self-service account deletion | Users cannot remove their data through the app | Documented operator process needed | Verified deletion/export flow |
| No committed browser E2E suite | UI regressions depend on manual QA | 78 API integration tests + scripted Playwright/axe QA | Commit Playwright + axe suite in CI |
| Dependency advisories | 0 vulnerabilities as of 26 December 2026 (production and dev) | Lockfile, upgraded majors, monthly audit review | Re-audit before every release; future advisories can appear |
| Entry bundle ~335 KB raw / ~105 KB gzip | Acceptable for the pilot; grew from ~290 KB with React Router 7; PostPage remains the largest lazy chunk (~196 KB raw / ~58 KB gzip) | Route-level splitting; no Vite >500 KB warning; local fonts | Further component-level splitting if measurements justify it |
| Production migrations require a release step | Forgetting to migrate blocks new code | `AUTO_MIGRATE` default is false in production; documented release checklist | Automated deployment gate |
| No load test | Unknown pilot-scale limits | Aggregate queries, capped lists | Load test before launch |
| Email delivery unmonitored | Verification/reset failures may go unnoticed | Durable outbox, aggregate health status, admin diagnostics, operator commands | Provider bounce/suppression integration and alerting |
| Real-provider email unproven | TLS/outbox logic is tested, but no owner credentials/DNS/mailbox were available | Fail-closed config, `mail:check`, `mail:smoke`, setup guide | Complete owner acceptance record |

---

## 6. Dependencies and ownership

| Workstream | Depends on | Accountable |
|---|---|---|
| Product direction and scope changes | Owner decision | Project owner |
| Design acceptance | Owner review | Project owner |
| Application code and tests | Repository access, Node/PostgreSQL | Developer/AI agent |
| Hosting, TLS, DNS, SMTP | Infrastructure accounts | Operator/owner |
| Privacy notice and deletion policy | Legal/policy review | Owner |
| Student-ID review at launch | Trained administrator | Owner |
| Faculty approval | Administrator with institutional context | Owner |
| Backup and incident response | Hosting and operational process | Operator |

The AI agent can implement and verify code but cannot accept legal, institutional, or operational risk on the owner's behalf.

---

## 7. Launch checklist

### Engineering

- [x] `npm run typecheck` passes.
- [x] `npm run lint` passes with zero warnings.
- [x] `npm test` passes 78/78.
- [x] `npm run build` passes for API and web.
- [x] `npm run check` passes end to end.
- [x] Theme, responsive, zoom, reduced-motion, and accessibility sweeps complete.
- [x] Fresh PostgreSQL database migration + seed + full check verified.
- [x] Route-level bundle split completed; no Vite chunk-size warning.
- [ ] Playwright smoke suite added to CI (recommended, not blocking the MVP; one-off QA scripts are not committed).
- [x] Dependency audit triaged: `npm audit --omit=dev` and `npm audit` report 0 vulnerabilities (26 December 2026); re-run before release.

### Operations

- [ ] Production PostgreSQL provisioned with backups/PITR.
- [ ] Persistent upload volume provisioned and backed up.
- [ ] HTTPS, origin, proxy, and secure-cookie configuration verified.
- [ ] Authenticated TLS SMTP configured; sender domain verified; SPF/DKIM/DMARC published; `mail:check` and a controlled smoke test passed.
- [ ] Production registration confirmation observed in a controlled mailbox with SPF/DKIM/DMARC results recorded.
- [ ] Demo accounts absent; demo seed disabled.
- [ ] Admin and moderator accounts provisioned with unique credentials.
- [ ] Monitoring, logs, and alert recipient defined.
- [ ] Restore rehearsal completed.

### Policy

- [ ] Privacy notice published.
- [ ] Retention schedule approved.
- [ ] Account deletion/export process documented.
- [ ] Community guidelines and moderation policy published.
- [ ] Security contact and incident process defined.
- [ ] Institutional use of the UIU name reviewed.

---

## 8. Release history

| Version | Date | State |
|---|---|---|
| 1.0.0 | 2026-12-04 | MVP complete; local and fresh-database verification passing |
| Unreleased | 2026-12-05 | Security, pagination, media, index, and bundle hardening; 57 tests passing |
| Unreleased | 2026-12-11 | Light/Dark/System themes, durable encrypted email outbox, production SMTP enforcement; 74 tests passing |
| Unreleased | 2026-12-26 | Dependency major upgrades (0 audit vulnerabilities), security/optimization pass, migration 004 indexes, aggregate health + admin diagnostics, tenant/self-verification safeguards, axe fixes; 78 tests passing |

See `CHANGELOG.md` for user-facing changes.
