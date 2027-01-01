# Qonnect — Email Delivery Audit

**Audit date:** 11 December 2026  
**Latest verification:** 26 December 2026  
**Scope:** registration verification and password-reset email, from the HTTP request through token creation, durable queueing, SMTP submission, verification-link handling, and account activation.  
**Environment:** the repository checkout, embedded PGlite for automated tests, and the local development server for browser journeys.  
**Dependencies preserved:** Express, PostgreSQL/PGlite with raw SQL, Nodemailer, bcryptjs, React 18 + Vite, CSS Modules. No queue service, ORM, or third-party mail SDK was added.

---

## 1. Status and claim boundary

**Code status:** complete for this phase. Production configuration fails closed without authenticated TLS SMTP, a verified sender address, an HTTPS application URL, and a 32-byte outbox encryption key. Delivery is durable and retried. Verification links are single-use and GET-safe.

**Automated status:** **78/78 API tests across 10 suites pass**, including 16 dedicated email-delivery cases and the production SMTP/TLS validation cases. Typecheck, lint, and both production builds pass (`npm run check`, exit 0, 26 December 2026). Migration `004_cleanup_and_review_indexes.sql` adds expiry indexes for the token/session cleanup paths without changing the mail contract.

**Browser status:** the registration → queued → resend → explicit confirmation → onboarding path was exercised against the running app in dark theme, including invalid and already-used tokens. The browser flow made no verification POST merely by opening a link.

**What is not proven:** an actual message has **not** been submitted to a real provider or delivered to a real mailbox from this checkout. That requires owner-supplied SMTP credentials, a provider-verified sender domain, DNS access for SPF/DKIM/DMARC, and a controlled test mailbox. No DNS record or credential in this document or in the repository is real. See [EMAIL_DELIVERY_SETUP.md](./EMAIL_DELIVERY_SETUP.md) for the exact owner actions.

The correct claim today is: **the application is production-capable and fails closed; real-provider acceptance and inbox placement remain owner acceptance checks.**

---

## 2. Flow trace

### 2.1 Current registration and verification flow

```text
POST /api/v1/auth/register
  ├─ validate UIU domain, department, session, password, student ID
  ├─ hash password (bcrypt)
  ├─ BEGIN
  │    ├─ INSERT users (pending_email_verification)
  │    ├─ supersede older verification tokens
  │    ├─ INSERT email_verification_tokens (SHA-256 hash, 24 h TTL)
  │    ├─ cancel older queued verification emails
  │    └─ INSERT email_outbox (encrypted token payload, pending)
  ├─ COMMIT
  └─ 201 { emailDelivery: 'queued', deliveryId, retryAfterSeconds }

In-process worker (every 15 s by default)
  ├─ recover exhausted expired leases → failed
  ├─ claim one due row with FOR UPDATE SKIP LOCKED, lease 120 s
  ├─ decrypt AES-256-GCM payload bound to the row id
  ├─ re-check token still unused and unexpired
  ├─ Nodemailer over authenticated TLS (465 implicit or 587 STARTTLS)
  ├─ accepted → wipe ciphertext/iv/tag, status accepted
  ├─ transient 4xx/network → exponential backoff + jitter, pending
  └─ permanent 5xx/auth/config or attempts exhausted → failed, wipe payload

GET /verify-email?token=…
  └─ renders the confirmation page only; no token is consumed and no POST is sent

POST /api/v1/auth/verify-email { token }
  ├─ conditional UPDATE consumes the hash exactly once
  ├─ update email_verified_at + account_status = pending_student_id_review
  ├─ cancel any still-pending verification email
  └─ create session; 200 { user }

POST /api/v1/auth/resend-verification { email }
  ├─ serialize per account with FOR UPDATE
  ├─ enforce cooldown (default 60 s) and hourly cap (default 5)
  ├─ issue a new token, supersede the old one, cancel the old email
  └─ generic 202 regardless of account existence, cooldown, or cap
```

### 2.2 Pre-implementation findings

The initial trace, supported by `docs/DECISIONS.md` (D-17) and the previous architecture notes, found this shape:

- `lib/mailer.ts` was an intent-specific adapter (`sendVerificationEmail`, `sendPasswordResetEmail`).
- SMTP was used when `SMTP_HOST` was set; otherwise development used a console sink.
- Production only warned when SMTP was absent and could still report registration success, leaving the user with no durable record of a failed or unsent message.
- Delivery happened inline from the request path. A transient provider failure at that moment was logged, not retried.
- There was no outbox table, no delivery state, no retry/backoff, no permanent-failure dead-letter, and no operator retry path.
- Tokens were hashed at rest, but no durable queue meant there was no need for payload encryption or payload lifecycle rules.
- TLS/port consistency was not enforced as a startup contract.
- The verification page exposed the token in the URL and there was no explicit “confirm” step separating link previewing from consumption.

The changes below address these gaps without changing the account-state model: email verification still advances only `pending_email_verification → pending_student_id_review`, and student-ID review remains manual.

---

## 3. Findings and resolution

| ID | Finding | Impact | Resolution |
|---|---|---|---|
| E-01 | Production could boot without SMTP and fall back to console delivery. | A deployment could look healthy while no verification email could ever be sent. | Production startup requires `SMTP_HOST`, username + password, and `MAIL_FROM_ADDRESS`; the console sink is development/test only. |
| E-02 | Delivery was attempted inline with no durable record. | A transient outage lost the message; registration success implied more than the server could guarantee. | Transactional outbox row created in the same transaction as the user and token. |
| E-03 | No retry policy. | Temporary 4xx/timeouts required the user to guess and resend. | Worker retries transient failures with exponential backoff and jitter, honours `Retry-After`, and stops at a bounded attempt count. |
| E-04 | No permanent-failure handling. | Auth/config/5xx failures could be retried forever or silently dropped. | 5xx/auth/config failures dead-letter immediately; payloads are wiped and the event is marked `failed`. |
| E-05 | No crash recovery for an interrupted send. | A worker crash could strand a message forever. | Lease expiry recovery; exhausted final-attempt leases become `failed` instead of remaining `processing`. |
| E-06 | Token material could be needed after the transaction for a later send. | Storing it plainly would create a durable secret leak. | Payload encrypted with AES-256-GCM, AAD-bound to the outbox row id; key is 32 bytes from the environment. Production requires it. |
| E-07 | TLS mode was not a validated contract. | Port 465/587 misconfiguration could downgrade or fail unpredictably. | 465 requires `secure=true`; 587 requires STARTTLS (`requireTLS=true`); port 25 is rejected; other ports must explicitly require encryption. Minimum TLS 1.2 and certificate verification are enforced. |
| E-08 | Opening a verification link consumed the token. | Mail scanners/link previews could burn the user’s link. | The page only displays a confirmation form; a separate POST consumes the token. |
| E-09 | Resends could be spammed and old links stayed valid. | Token sprawl and email bombing. | Per-account cooldown (60 s) and hourly cap (5), serialized by a row lock; each new token supersedes and cancels older emails. |
| E-10 | Resend could reveal whether an account exists. | Account enumeration. | A single generic `202` response for unknown, cooling-down, and capped accounts; no account-specific delivery id on resend. |
| E-11 | Failed messages had no operator path. | Diagnosis meant reading the database or logs manually. | `mail:check`, `mail:smoke`, `outbox:status`, `outbox:retry`; public health/readiness expose aggregate status only, while admin-only `GET /api/v1/admin/diagnostics` returns mail mode and outbox counters without recipients or payloads. |
| E-12 | No template/escaping tests. | A display name or URL could break markup or plain-text clients. | Responsive table-based HTML plus plain-text alternative; all dynamic values escaped; tests cover both parts. |
| E-13 | Delivery-language overclaim. | “Email sent” was shown before any relay acceptance. | UI says queued/retrying/accepted; it explicitly states relay acceptance does not guarantee inbox placement. |
| E-14 | Full recipient addresses and tokens could appear in logs. | Privacy/security leak through operational logs. | Structured logs use event ids and masked recipients only; Nodemailer debug/logger are disabled. |

---

## 4. Implemented architecture

### 4.1 Transactional enqueue

- `apps/api/src/routes/auth.ts` inserts the user, verification token, and outbox event in one transaction.
- If any insert fails, the account is not left behind.
- Password resets use the same enqueue path with `password_reset` events and a one-hour token.
- `cancelPendingEmails()` prevents a superseded or already-used link from being delivered later.

### 4.2 Encrypted, self-deleting payload

`apps/api/src/lib/outboxCrypto.ts`:

- AES-256-GCM, 12-byte random IV, authentication tag stored separately.
- Additional authenticated data is `qonnect-email-outbox:<row-id>`, so ciphertext cannot be moved to another row.
- Payload includes the raw token, token row id, display name, expiry, TTL, event kind, and template variant.
- Payload is wiped on `accepted`, `cancelled`, and terminal `failed`; only hashes remain in the token tables.
- Development derives a deterministic, clearly non-production key from a fixed label. Production requires `EMAIL_OUTBOX_ENCRYPTION_KEY` as 64 hex characters or base64 for 32 bytes.

### 4.3 Outbox worker and state machine

`apps/api/src/services/emailOutbox.ts`:

- Statuses: `pending → processing → accepted | failed | cancelled`.
- Claim query uses `FOR UPDATE SKIP LOCKED`, so multiple app instances cannot send the same row concurrently.
- Lease: 120 s default; an expired lease is claimable again and an exhausted lease is failed.
- Backoff: `base × 2^(attempt−1)`, capped, with 0.8–1.2 jitter; `Retry-After` is honoured up to the cap.
- Defaults: 6 attempts, 30 s base, 3600 s maximum, 15 s poll interval, batch of 10.
- Before sending, the worker re-checks that the token is still unused and unexpired. Dead links are cancelled, not sent.
- `accepted` means the provider’s MSA accepted the message. It does not mean the recipient’s inbox received it.
- Delivery is at-least-once: a crash after SMTP acceptance but before the status commit can send a duplicate. Verification tokens are single-use, so a duplicate link is harmless; resend creates a new token.
- Cleanup runs at most every six hours and deletes accepted/cancelled/failed outbox rows older than 30 days, tokens expired for at least 30 days, and sessions expired or revoked for at least 30 days. Failed rows retain safe error metadata for that window for operator diagnosis.

### 4.4 SMTP transport

`apps/api/src/lib/mailer.ts`:

| Provider mode | Port | Configuration | Nodemailer |
|---|---|---|---|
| Implicit TLS | 465 | `SMTP_SECURE=true`, `SMTP_REQUIRE_TLS=false/empty` | `secure: true` |
| STARTTLS submission | 587 | `SMTP_SECURE=false`, `SMTP_REQUIRE_TLS=true` | `secure: false`, `requireTLS: true` |
| Provider alternate MSA | e.g. 2525 | `SMTP_SECURE` or `SMTP_REQUIRE_TLS` must explicitly select encryption | validated by the same rules |

- `rejectUnauthorized: true`, `minVersion: 'TLSv1.2'`.
- Pooled transport, two connections, 100 messages per connection.
- 15 s connection timeout, 10 s greeting timeout, 30 s socket timeout.
- `logger: false`, `debug: false`; the application never prints AUTH exchanges, bodies, tokens, or full token URLs.
- Startup rejects port 25 and contradictory port/TLS combinations.
- `verifyMailTransport()` is a connectivity + authentication check only; it makes no SPF/DKIM/DMARC or inbox-placement claim.
- `/api/health` reports `checks.mail: degraded` during a provider outage while core readiness stays green, so an outage does not crash-loop the service. `/api/health/ready` reports `degraded`. Public probes are aggregate-only and rate-limited (120 requests/minute per IP); provider mode, error code, and outbox counts are available only from the admin-authenticated `GET /api/v1/admin/diagnostics` route.

### 4.5 API and frontend contract

| Endpoint | Contract |
|---|---|
| `POST /auth/register` | `201`; account and outbox row committed atomically; returns `emailDelivery: 'queued'`, a `deliveryId`, and cooldown. Development may also return `devVerificationUrl`. |
| `GET /auth/email-delivery/:eventId` | UUID-scoped status only: `queued`, `retrying`, `sending`, `accepted`, `failed`, `cancelled`; no recipient, token, or provider response. |
| `POST /auth/resend-verification` | Enumeration-safe `202`; cooldown and cap enforced server-side; no account-specific `deliveryId`. |
| `POST /auth/verify-email` | Explicit consumption; distinguishes invalid/expired, already-used, and success; removes the token from browser history on success. |
| `POST /auth/forgot-password` | `202` regardless of account existence; queues a one-hour reset link. |
| `POST /auth/reset-password` | Conditional consume inside the password-update transaction. |

Frontend components:

- `RegisterPage` shows a masked address (`q••••••@uiu.ac.bd`), the queued state, resend cooldown, and development-only link when present.
- `EmailDeliveryNote` polls only the registration delivery id every eight seconds until a terminal state and uses honest status copy.
- `VerifyEmailPage` requires a “Confirm email” action, shows the ready/working/success/error states, and never auto-submits on mount.
- Reset and verification pages keep development links out of production responses via `EXPOSE_DEV_EMAIL_LINKS=false`.

### 4.6 Operator tooling

| Command | Purpose | Safety |
|---|---|---|
| `npm run mail:check` | SMTP connect + auth + TLS diagnostic | Prints mode, port, TLS kind, verified flag, error code; no credentials |
| `npm run mail:smoke` | Controlled staging message through the real submission path | Requires `MAIL_SMOKE_TO`; refuses production unless `MAIL_SMOKE_ALLOW_PRODUCTION=true` |
| `npm run outbox:status` | Status counts, due count, oldest pending, failed event ids/codes | No recipients or payloads |
| `npm run outbox:retry -- <id>` | Requeue a failed event with an intact payload | Fails safely when the payload was wiped; the correct recovery is a fresh user resend |

---

## 5. Security properties verified

- Raw verification/reset tokens never appear in `email_outbox`; only authenticated ciphertext and the matching token-table hash.
- Tampering with ciphertext, IV, tag, or row id fails authentication and cancels the event.
- The token is consumed by `UPDATE … WHERE used_at IS NULL AND expires_at > now()` inside the account-update transaction; concurrent confirmations cannot both win.
- Verification supersedes all older outstanding verification tokens for that account.
- Registration/resend serializes on the user row, so concurrent resends cannot both pass cooldown/cap checks.
- Resend responses are identical across unknown accounts, cooldown, and cap.
- Production rejects `EXPOSE_DEV_EMAIL_LINKS=true`, `DISABLE_RATE_LIMIT=true`, non-HTTPS base URLs, missing SMTP credentials, missing sender, missing key, and a disabled worker.
- Logs contain event ids, event types, attempt counts, durations, and safe error codes. Recipients are masked; bodies, tokens, and token URLs are absent.
- The console development sink never prints bodies or links; development links are returned to the local API/UI only.
- Public health output is safe to expose: aggregate status only, no provider modes, error codes, recipients, tokens, or queue counts. Detailed diagnostics require an authenticated administrator.

---

## 6. Automated evidence

`apps/api/tests/email.test.ts` — 16 cases:

1. Pending user, hashed token, and encrypted outbox event are created atomically.
2. Outbox payload uses authenticated encryption and rejects tampering.
3. A token is not consumed until the explicit confirmation POST.
4. A due event is accepted once and the payload is wiped.
5. Transient 4xx failures retry with backoff and then accept.
6. Permanent 5xx failures dead-letter and wipe token material.
7. An expired worker lease is recovered without a concurrent double send.
8. An expired verification event is cancelled instead of sending a dead link.
9. An expired final-attempt lease becomes `failed`, not stranded `processing`.
10. Token cleanup happens only after the retention window.
11. Resend enforces cooldown, invalidates the old token, and permits one new link.
12. The hourly cap applies without account enumeration.
13. Templates escape dynamic values and include HTML and plain text.
14. Contradictory SMTP TLS modes are rejected.
15. Nodemailer options are TLS-safe for implicit and STARTTLS submission.
16. A malformed delivery identifier returns a generic not-found.

`apps/api/tests/hardening.test.ts` additionally covers strict boolean parsing, production database/flag requirements, production mail/TLS fail-closed behaviour, no PGlite fallback, PostgreSQL certificate verification, origin policy, and media-path containment.

**Latest command result (26 December 2026):**

```text
npm run check   # default ephemeral PGlite + uploads
Test Files  10 passed (10)
Tests       78 passed (78)
EXIT:0
```

The 16 email cases remain green; the four new tests in the same 78-test run cover cross-university academic context, faculty self-verification, pre-parse origin rejection, and no-store/noindex API caching. The password-change test now also proves an outstanding reset token is invalidated, and the admin test checks diagnostics are admin-only. Typecheck, ESLint with zero warnings, API build, and web production build all passed. After the React Router 7 upgrade the entry chunk is 335.29 kB raw / 104.59 kB gzip, `PostPage` 195.73 kB raw / 57.52 kB gzip, and CSS 57.92 kB raw / 12.16 kB gzip. Earlier 11 December result was 74/74 with ~293 kB entry.

---

## 7. Browser evidence

Exercised against `http://localhost:5173` with the real API and PGlite:

- Registration with a seeded UIU domain returned the queued state and masked address (`q••••••@uiu.ac.bd`).
- Resend returned the generic “if that address needs confirmation…” message and started the 60-second cooldown.
- Opening `/verify-email?token=…` rendered the confirmation page and made **no** verification POST.
- Clicking “Confirm email” sent exactly one POST, consumed the token, removed it from the URL, showed “Email confirmed,” and onboarding reflected the verified email and pending ID review.
- An invalid token showed the invalid/expired state.
- Reusing a consumed token showed the already-used state with a sign-in link.
- The verification ready and error states passed axe at 1440 in both light and dark themes with 0 violations and 0 incomplete results.
- Theme QA verified System mode, explicit dark persistence, live OS preference changes, and pre-paint dark resolution; see `docs/UI_UX_AUDIT.md`.

The 26 December post-upgrade sweep recorded **50 axe scans, 0 violations**, **156/156 route overflow checks plus 26/26 `/admin` checks** across 13 widths in both themes, **8/8 reduced-motion checks**, **12/12 zoom checks**, **4/4 lightbox checks**, and **3/3 CSP smoke checks**; the earlier 11 December theme sweep recorded 44 axe scans, 144/144 overflow checks, and 8/8 reduced-motion checks, including the email screens in light and dark.

---

## 8. Residual risks

| Risk | Status / mitigation |
|---|---|
| Real SMTP acceptance and inbox placement are unproven in this checkout. | **Owner acceptance test required.** Use `mail:check` then `mail:smoke` with owner credentials and a controlled mailbox. |
| SPF/DKIM/DMARC alignment and provider reputation are owner/DNS concerns. | Placeholders and checklist in `docs/EMAIL_DELIVERY_SETUP.md`; no records are invented. |
| At-least-once delivery can duplicate a message after a crash at the acceptance boundary. | Accepted trade-off; tokens are single-use and duplicates are harmless. |
| Only one in-process worker model is implemented. | Safe across instances via `SKIP LOCKED`; each instance may run the worker. No external worker is configured. |
| No bounce/complaint feedback loop or suppression list. | Provider console/API is the current operational surface. Track as a post-launch enhancement. |
| Single outbox encryption key; rotation requires draining. | Documented rotation procedure in the setup guide; failed old-key payloads cancel safely rather than send garbage. |
| Logs/metrics are process-local. | Public health is aggregate-only; admin diagnostics and outbox counts are exposed behind admin auth; production log aggregation is a deployment concern. |
| No committed browser E2E test for the email flow. | The flow was verified manually in a real browser and is covered by API integration tests. Playwright remains a follow-up. |

---

## 9. Owner-controlled blockers

These are **not code defects** and cannot be resolved from the repository:

1. Choose a transactional email provider and generate SMTP credentials.
2. Verify the sending domain and obtain the provider’s exact SPF, DKIM, and DMARC values.
3. Publish those records with DNS access; wait for propagation.
4. Provide an HTTPS production `APP_BASE_URL`/`WEB_ORIGIN`.
5. Store `EMAIL_OUTBOX_ENCRYPTION_KEY`, SMTP credentials, and the database URL in the deployment secret manager.
6. Run `npm run mail:check`, then `npm run mail:smoke` with `MAIL_SMOKE_TO` pointing at a controlled mailbox.
7. Complete one real registration with a mailbox the owner controls, confirm the link, and inspect the received headers for SPF/DKIM/DMARC and spam placement.
8. Confirm the provider’s sending limits, bounce handling, and retention requirements.

Until steps 1–7 are complete, “email delivered to a real inbox” must not be claimed.

---

## 10. Files

| Area | File |
|---|---|
| Production validation, TLS resolution | `apps/api/src/config.ts` |
| SMTP transport, health, safe logging, smoke sender | `apps/api/src/lib/mailer.ts` |
| Outbox queue, worker, retry, cleanup, metrics | `apps/api/src/services/emailOutbox.ts` |
| AES-256-GCM payload encryption | `apps/api/src/lib/outboxCrypto.ts`, `apps/api/src/lib/secrets.ts` |
| Templates | `apps/api/src/lib/emailTemplates.ts`, `apps/api/src/lib/emailTypes.ts` |
| Registration/resend/reset/verification routes | `apps/api/src/routes/auth.ts` |
| Outbox schema and indexes | `apps/api/migrations/003_email_outbox.sql`, cleanup indexes in `004_cleanup_and_review_indexes.sql` |
| Health/readiness and admin diagnostics | `apps/api/src/app.ts`, `apps/api/src/routes/admin.ts` |
| Operator scripts | `apps/api/src/scripts/mailCheck.ts`, `mailSmoke.ts`, `outboxStatus.ts`, `outboxRetry.ts` |
| Tests | `apps/api/tests/email.test.ts`, `apps/api/tests/hardening.test.ts` |
| Frontend states | `apps/web/src/pages/RegisterPage.tsx`, `VerifyEmailPage.tsx`, `apps/web/src/components/EmailDeliveryNote.tsx` |
| Configuration template | `.env.example` |
| Setup guide | `docs/EMAIL_DELIVERY_SETUP.md` |

---

## 11. Conclusion

The original flow could report success without a durable delivery path and had no retry, TLS-contract, or payload-lifecycle guarantees. The implementation now commits the account, token, and encrypted email event atomically; sends through authenticated TLS; retries transient failures; dead-letters permanent ones; recovers leases; wipes token-bearing payloads; and exposes honest delivery states. Automated and browser evidence support those claims.

The only remaining completion step is owner-controlled real-provider acceptance: credentials, verified domain, DNS authentication, and a real mailbox. That step is documented and deliberately not simulated.
