# Qonnect Security and Privacy

**Scope:** Qonnect MVP, web application and API.  
**Security posture:** Server-authoritative permissions, private-by-default identity data, revocable sessions, validated uploads, and conservative production defaults.  
**Last updated:** 26 December 2026

This document describes the implemented controls, the reasoning behind them, and the risks that remain. It is an engineering document, not a legal privacy policy. A public launch also needs a reviewed privacy notice, retention schedule, and incident-response process.

---

## 1. Assets and trust boundaries

| Asset | Why it matters | Where it lives |
|---|---|---|
| Student ID | Private institutional identifier; could enable impersonation or harassment | `users.student_id`; owner and admin review only |
| Email address | Private contact and login identifier | `users.email`; owner, auth flows, admins |
| Password hash | Credential material | `users.password_hash` (bcrypt) |
| Session tokens | Bearer-equivalent browser credential | Raw token in `httpOnly` cookie; SHA-256 hash in `auth_sessions` |
| Email/reset tokens | One-time account recovery capability | SHA-256 hash in token tables |
| Private uploads | Unpublished or moderated media | `uploads/`; authorised API route only |
| Moderation and audit data | Trust decisions and accountability | `reports`, `moderation_actions`, `audit_logs` |
| Application secrets | Database and SMTP access | Environment variables, never committed |

Trust boundaries:

```text
Untrusted browser / public internet
        │  HTTPS, cookies, user content, uploads
        ▼
Express API  ── validates, authorises, rate-limits, sanitises
        │
        ├── PostgreSQL / PGlite  (parameterised SQL)
        ├── Upload directory      (generated names, re-encoded WebP)
        └── SMTP provider         (server-to-server)
```

The API is the only trusted decision point. Frontend route guards improve the experience but are not security controls.

---

## 2. Authentication

### Password storage

- Passwords are hashed with **bcrypt** through `bcryptjs`.
- Cost factor defaults to **12** (`BCRYPT_ROUNDS`, allowed 8–15).
- Password inputs are 8–72 characters and require lowercase, uppercase, and a number.
- Hashes are never returned by any endpoint or written to logs.
- Login performs a dummy bcrypt comparison when the email is unknown, reducing timing differences without revealing whether an account exists.

### Sessions

- Login and email verification create a **revocable server-side session**.
- The cookie token is 32 random bytes encoded as base64url.
- Only a **SHA-256 hash** of the token is stored in `auth_sessions`.
- Cookie flags: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` when `NODE_ENV=production`.
- Cookies are host-only; no `Domain` attribute is set.
- Session lifetime defaults to 30 days (`SESSION_TTL_DAYS`, 1–90).
- Logout revokes the current session and clears the cookie.
- Password reset revokes **all** sessions.
- Authenticated password change revokes all **other** sessions and preserves the current browser.
- “Sign out other sessions” revokes every session except the current one.
- Session lookup joins the user row on every request, so account status and role changes take effect without re-login.
- `last_seen_at` is updated at most every 15 minutes to avoid a write on every request.

There is no JWT. A database record is deliberately used so revocation is immediate and auditable.

### Email verification and password reset

- Verification tokens expire after **24 hours**; reset tokens after **1 hour**.
- Tokens are single-use. Consuming a token uses a conditional `UPDATE ... WHERE used_at IS NULL AND expires_at > now()` inside the same transaction that updates the account; a concurrent second request cannot win.
- Consuming a token marks all other outstanding tokens of that purpose for the member as used.
- Only token hashes are stored. Raw token material needed by a later delivery is AES-256-GCM-encrypted in the outbox, bound to the outbox row id, and wiped on acceptance, cancellation, expiry, or permanent failure.
- Registration writes the pending user, initial verification token, and encrypted outbox event in one transaction, so a token or queue failure cannot leave a half-created member.
- The outbox worker claims rows with `FOR UPDATE SKIP LOCKED`, retries transient failures with backoff, dead-letters permanent failures, and recovers expired leases.
- Verification links are GET-safe: opening a link does not consume it; a separate POST consumes the token and creates the session.
- Resend enforces a per-account cooldown and hourly cap and returns an enumeration-safe response.
- Production requires authenticated TLS SMTP, a verified sender address, and the outbox key. Missing or contradictory configuration fails startup; there is no console fallback.
- Verification advances the account only from `pending_email_verification` to `pending_student_id_review`.
- Reset responses are intentionally identical whether or not the address exists.
- An authenticated password change revokes other sessions, marks every outstanding password-reset token used in the same transaction, and cancels queued reset emails, so an older link cannot undo the new password.
- In development, one-time links can be returned in API responses when `EXPOSE_DEV_EMAIL_LINKS=true`. This flag must be off in production.

### Database and startup

- Production requires a PostgreSQL `DATABASE_URL`; embedded PGlite is refused.
- PostgreSQL TLS is used automatically for non-loopback production hosts unless TLS is explicitly disabled. Certificates are verified.
- `sslmode=require`, `verify-ca`, `verify-full`, `ssl=true`, and `DATABASE_SSL_CA` all enable verified TLS. `sslmode=no-verify` and unverified `uselibpqcompat` modes are rejected in production.
- SSL query parameters are stripped from the connection string and authoritative SSL options are passed to `pg.Pool`, preventing a URL parameter from silently downgrading verification.
- Pool connection, idle, and statement timeouts are bounded.
- Migrations run in transactions; PostgreSQL takes a transaction advisory lock and re-checks `schema_migrations` before applying.
- `AUTO_MIGRATE` defaults to true outside production and false in production. A release step or a deliberate flag is required for production migrations.

### Account states and participation

The account state machine is enforced in middleware:

```text
pending_email_verification → pending_student_id_review → active
                                                       ↘ rejected
active → suspended
```

`requireParticipant` checks `account_status = active` on every write, independently of the UI. Pending, rejected, and suspended members can read public content and manage their own settings but cannot post, comment, answer, evaluate, upvote, report, or upload.

### Administrator and faculty trust

- Admin and moderator checks are role-based and server-side.
- Student-ID approval is admin-only and cannot be applied to the administrator's own account.
- Faculty nomination and approval are two separate admin decisions; both block self-action and the review `UPDATE` is guarded by the current role/status so duplicate or stale decisions return `409`.
- Faculty answer verification requires an active account with `role = faculty` and `faculty_status = approved`, and faculty cannot verify their own answer.
- Only the faculty member who added a verification, or an administrator, can remove it.
- The asker alone can accept an answer, and never their own answer.

---

## 3. Authorization and business-rule controls

| Risk | Control |
|---|---|
| Pending account writes | `requireParticipant` on every community mutation |
| Editing another member's content | Ownership checks in route handlers before update/delete |
| Self-upvote | Explicit reject when `post.author_id === viewer.id` |
| Duplicate upvote | `PRIMARY KEY (post_id, user_id)` plus toggle transaction |
| Self-evaluation | Explicit reject when the evaluator authored the answer |
| Incorrect verdict without explanation | Shared Zod schema plus server validation |
| Accepting another member's answer | Post author check and answer-parent check |
| Accepting own answer | Explicit reject |
| Faculty impersonation | `requireFaculty` plus approved status |
| Student-ID self-approval | Explicit self-review reject |
| Faculty self-approval | Explicit self-review reject and guarded status transition |
| Faculty self-verification | Answer-author check on the verify route and `canFacultyVerify = false` on own answer DTOs |
| Reporting own content | Explicit author check |
| Duplicate open reports | Application check plus partial unique index |
| Reading hidden media | Authorised media route; owner, post author, or moderator only |
| Attaching another member's upload | Ownership and unattached-media checks in the post transaction |
| Cross-university academic context | Subject, department, and session must belong to the authenticated viewer's university |
| UI-only restrictions | Every write repeats the check in the API |

`GET` responses may include viewer-specific capability booleans (`canEdit`, `canAccept`, `canEvaluate`, `canFacultyVerify`). These are convenience hints; the corresponding write endpoints re-check the rule.

---

## 4. Input, output, and injection safety

### SQL

- Every query uses `$n` parameters through the database adapter.
- Dynamic SQL is limited to fixed fragments and bound values (filters, sort direction, search terms).
- User input is never interpolated into SQL text.
- Database errors are not returned to clients.

### Request validation

- Zod schemas in `packages/shared/src/schemas.ts` are the single validation contract for browser and server.
- Bodies, filters, route-specific payloads, and uploaded image metadata are validated.
- Field errors are returned as a map for inline display.
- Unknown routes and malformed JSON return the standard error shape.

### Markdown and XSS

- Bodies are rendered with `react-markdown` and `remark-gfm`.
- Raw HTML is skipped (`skipHtml`); there is no `dangerouslySetInnerHTML`.
- Links are only rendered as clickable when they use `http:` or `https:`, and open with `rel="noreferrer noopener"`.
- External images in Markdown are not embedded; Qonnect media must use the upload pipeline.
- React escapes text by default. User names and titles are rendered as text, not HTML.
- Email templates escape the member's display name.

### Headers and browser policy

Helmet sets:

- Content Security Policy: default/script/connect/font restricted to self; images allow self, data, and blob; frames denied; object denied; base URI and form action restricted to self. `style-src` allows inline styles because React components and CSS-in-JS-free style attributes require it.
- `Referrer-Policy: no-referrer`.
- `X-Content-Type-Options: nosniff`.
- `X-Frame-Options`/frame-ancestors protection against clickjacking.
- `Cross-Origin-Resource-Policy: cross-origin` so media can be requested from the API origin in development.

`x-powered-by` is disabled.

Cache hardening:

- Every `/api` response defaults to `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`. Authenticated feeds, profiles, and account responses therefore cannot be reused by browser, shared-proxy, or search-engine caches. Published media deliberately overrides this with a long-lived immutable cache policy; private media stays `private, no-store`.
- The SPA shell and `index.html` fallback use `Cache-Control: no-cache`; hashed assets under `/assets/` use `public, max-age=31536000, immutable`.
- `robots.txt` disallows `/api/` as well as account and moderation routes.
- Text responses are compressed above 1 KB; image responses are already WebP and are skipped by content type.

### CORS and CSRF

- CORS is credential-aware and limited to the configured frontend/API origins.
- Unknown origins receive no CORS approval.
- Every state-changing API request with an `Origin` header must match the request origin or the allowlist; otherwise it is rejected with `403`.
- In production, a missing `Origin` and `Referer` is rejected. Development and tests may omit both for non-browser clients; a `Sec-Fetch-Site: cross-site` header is always rejected.
- The expected request origin is built from a validated `Host` header, so a malformed request cannot form an `https://undefined` allowlist entry.
- Production startup rejects `DISABLE_RATE_LIMIT=true` and `EXPOSE_DEV_EMAIL_LINKS=true`, and requires `DATABASE_URL`.
- Cookies are `SameSite=Lax`, which blocks them on most cross-site subrequests.
- There is no separate CSRF token. The origin check plus `SameSite=Lax` is the chosen MVP defence.

### Open redirects

- Verification and reset links are constructed from configured `WEB_ORIGIN`, not from request input.
- No endpoint accepts an arbitrary redirect target.

---

## 5. Upload and media security

### Intake controls

- Authentication and active-account check before upload.
- One file per multipart request.
- Hard size limit from `MAX_IMAGE_BYTES` (default 10 MB); environment configuration may lower the shared cap but cannot raise it.
- Sharp inspects the **actual file signature**, not the extension or client MIME type.
- Accepted formats: JPEG, PNG, WebP.
- Input pixel limit: 50 megapixels, reducing decompression-bomb risk.
- Images are re-encoded to WebP at a maximum of 2400 px and thumbnailed at 900 px.
- EXIF, GPS, colour profiles, and original filenames are discarded in the re-encode.
- Files are written under generated UUID names. `mediaPath()` rejects empty keys, path separators, and `..`, then verifies the resolved path stays inside the upload root; serving reuses that helper.
- Both variants are awaited together. If either write fails, every generated output from that upload is removed best-effort; missing variants are treated as already clean.
- If the database insert fails, the newly written files are removed best-effort.
- `npm run cleanup:media` removes unattached media after a configurable grace period. It is dry-run by default, uses a file lock plus a PostgreSQL advisory transaction lock, and never selects media attached to a post (including hidden or removed moderation evidence).

### Serving controls

- Media is never exposed as a static directory.
- `GET /media/:id` and `/media/:id/thumb` resolve the media row joined to its post.
- Public only when the attached post is `published`.
- Unattached uploads are visible only to their uploader.
- Hidden/removed post media is visible only to the post author, media owner, or a moderator.
- Unauthorised reads return `404`, not `403`, to avoid confirming existence.
- Public media is cached immutably; private media is `private, no-store`.
- Responses are forced to `image/webp`.

Residual risk: re-encoding neutralises most malformed-image and metadata risks, but it is not a malware scanner. If arbitrary file hosting becomes a product requirement, add an asynchronous scanning service.

---

## 6. Rate limiting and abuse resistance

| Scope | Limit | Key |
|---|---|---|
| Login and registration | 20 / 15 min | Client IP |
| Forgot/reset/verify/resend | 20 / hour | Client IP |
| Media uploads | 40 / hour | Client IP |
| General API writes | 900 / 15 min | Client IP |
| Health probes | 120 / minute | Client IP |

- Limiting is applied after session attachment, so authenticated identity is available if a future limiter needs it.
- Reads are excluded from the general write budget and from the media-upload bucket, so normal diagram browsing is not throttled by the upload limit.
- `standardHeaders: draft-7` is enabled for observability.
- Tests disable limits explicitly with `DISABLE_RATE_LIMIT=true`; production refuses to start with that flag enabled.
- Set `TRUST_PROXY` only when a trusted reverse proxy is in front of Express. An incorrect value lets clients spoof `X-Forwarded-For`; a missing value can make all clients share one bucket.

`express-rate-limit` uses in-memory state by default. A multi-instance deployment should use a shared store (for example Redis) or platform-level rate limiting.

---

## 7. Privacy decisions

### Student ID

- Collected at registration and normalised to uppercase.
- Enforced unique across the platform.
- Visible to the owner through `/auth/me`.
- Visible to administrators in the student review queue.
- Never included in `PublicUser`, feeds, posts, comments, answers, notifications, or public profile responses.
- Never written to URLs or client logs by the application.
- The schema stores it as a nullable column so accounts can be deleted without breaking historical rows.

### Email

- Visible to the owner and to administrators reviewing an account.
- Used for authentication and notifications only.
- Not shown on public profiles.
- Login and forgot-password responses are generic to reduce enumeration.
- Registration intentionally returns a conflict for an existing email; this is a usability trade-off documented in section 10.

### Content and identity

- Public profiles expose display name, handle, role, faculty badge, bio, department, session, join date, and contribution counts.
- No follower counts, phone numbers, addresses, ID scans, or date of birth are stored.
- Reports and moderation notes are visible only to authorised staff.
- Audit entries are administrator-only.
- Notifications store server-authored messages and actor references; they may include display names and post titles.

### Local storage and tracking

- The frontend does not use `localStorage` or `sessionStorage` for identity.
- Authentication is cookie-only.
- No third-party analytics, advertising, or tracking scripts are included.
- Fonts are self-hosted via Fontsource; no runtime Google Fonts request is made.
- External links are plain links; no referrer is sent (`no-referrer`).

---

## 8. Logging and operational security

- Request logs record method, path, status, and duration.
- Logs do not record request bodies, cookies, tokens, passwords, or student IDs.
- Production error responses omit stack traces, SQL, and internal identifiers.
- Development email fallback masks recipients and never logs message bodies, tokens, or token-bearing links; returned development links must still be treated as sensitive.
- Outbox logs contain event ids, event types, attempt counts, durations, and safe error codes only; recipients are masked and payloads are never logged.
- Server startup validates configuration and exits on invalid values.
- `AUTO_SEED` is off by default outside development; server startup ignores it in production. The seed CLI also refuses production unless `ALLOW_PRODUCTION_SEED=true`.
- `.env`, uploads, database data, build output, and logs are gitignored.
- Graceful shutdown closes the database pool; a 10-second forced exit prevents a hung process.
- Health checks run `SELECT 1`, verify the upload volume, and return only aggregate status values from public endpoints. Provider modes, error codes, and outbox counters moved to the admin-only `GET /api/v1/admin/diagnostics` route. Health probes are rate-limited to 120 requests per minute per IP.
- Database initialization shares one in-flight promise, so concurrent probes, route modules, or tests cannot open two PGlite instances or PostgreSQL pools against the same configuration.
- Outbox cleanup removes accepted, cancelled, and dead-lettered events after the retention window (default 30 days), along with expired tokens and expired/revoked sessions. Active rows and active sessions are never touched.

### Secrets checklist

- Generate a strong database password and SMTP credentials outside the repository.
- Generate `EMAIL_OUTBOX_ENCRYPTION_KEY` with `openssl rand -hex 32` and store it in the secret manager; never reuse another secret.
- Keep `SEED_PASSWORD` out of public deployments; do not seed demo accounts there.
- Set `EXPOSE_DEV_EMAIL_LINKS=false` and `DISABLE_RATE_LIMIT=false` in production.
- Serve only over HTTPS; the session cookie is `Secure` in production and email links must use the HTTPS `APP_BASE_URL`.
- Restrict database, SMTP, and outbound network access to the application.
- Back up the database and upload volume together, encrypted at rest.
- Rotate credentials after any suspected exposure; rotate the outbox key only after draining pending payloads.

---

## 9. Threat model

| Threat | Likelihood | Impact | Mitigation | Residual |
|---|---:|---:|---|---|
| Credential stuffing | Medium | High | Rate limits, generic errors, bcrypt, no user enumeration on login | No MFA or breached-password screening |
| Session theft via XSS | Low | High | `httpOnly` cookie, CSP, no raw HTML, React escaping | A same-origin XSS would still be serious; dependency review required |
| CSRF | Low | High | `SameSite=Lax`, production origin allowlist, missing-origin rejection, no GET mutations | No synchroniser token; unusual non-browser tooling cannot use a browser cookie jar |
| IDOR on media/content | Medium | Medium | Server-side ownership and status checks; 404 for private media | Bugs remain possible; integration tests cover key paths |
| Privilege escalation | Low | High | Role + status checks on every route; self-review blocks; audit log | Compromised admin account has broad power |
| SQL injection | Low | High | Parameterised queries, no string interpolation | Dynamic filter construction must remain disciplined |
| Malicious image | Medium | Medium | Signature validation, pixel cap, Sharp re-encode, authorised serving | No antivirus or sandboxed decoder |
| Decompression bomb | Low | Medium | 50 MP input limit and byte cap | Large CPU use is still possible below the cap |
| Student-ID exposure | Low | High | Private schema mapping, admin-only queue, no public DTO field | Admin mistakes or database compromise |
| Email enumeration via registration | Medium | Low | Generic login/reset; registration conflict is explicit | An attacker can test whether an address is registered |
| Spam / flooding | Medium | Medium | Write and upload limits, moderation, reports | In-memory limits are per process; determined attackers can distribute IPs |
| Audit tampering | Low | High | Append-only app behaviour, admin-only read, FK-preserved actor | A database administrator can alter rows |
| Dependency compromise | Medium | High | Lockfile, pinned direct dependencies, `npm audit` review | Transitive advisories remain possible |

---

## 10. Known limitations and residual risks

1. **Manual student verification.** Email ownership is proven; identity is not. An administrator reviews the student ID without an institutional roster integration. A determined person with a UIU mailbox could submit someone else's ID. This is the largest trust limitation at launch.
2. **No MFA.** Password compromise gives full account access. Add TOTP or passkeys before handling sensitive institutional data.
3. **Registration reveals existing emails.** Duplicate registration returns a field conflict for usability. If enumeration becomes a concern, move to an email-confirmation-first flow.
4. **No CSRF synchroniser token.** The MVP relies on `SameSite=Lax` plus a production-enforced origin check. Add tokens if embedding or legacy browser requirements appear.
5. **In-memory rate limiting.** Limits reset on restart and are not shared across instances. Use a shared store or edge limiter for scale.
6. **Local media storage.** Single-instance only. Object storage with signed access or a private bucket plus the same authorization route is required for horizontal scaling.
7. **No antivirus scanning.** Re-encoding reduces image attack surface but does not prove a file is benign.
8. **No self-service account deletion.** A production operator needs a verified deletion/export process. Hard deletion cascades authored content; consider anonymisation to preserve community knowledge.
9. **Dependency drift.** At the 26 December 2026 hardening pass, both `npm audit` and `npm audit --omit=dev` report **0 vulnerabilities** after upgrading nodemailer 10, sharp 0.35, Zod 4, React Router 7, Vite 8, Vitest 5, and tsup 9 with esbuild 0.28.2. Re-run the audit before every deployment and keep the lockfile reviewed; future advisories will appear between passes.
10. **Email delivery depends on the provider.** Registration is durable and retries automatically, but a prolonged outage or bad sender reputation delays verification and password reset. Monitor outbox failures, bounces, and SPF/DKIM/DMARC results. Real-provider acceptance remains an owner deployment check.
11. **No security headers at the CDN layer beyond Helmet.** If a CDN terminates traffic, mirror HSTS and TLS settings there.
12. **Admin concentration.** Administrators can review IDs, manage faculty, moderate content, and read the audit log. Use separate operational accounts and least privilege in production.

---

## 11. Incident response outline

1. **Contain:** revoke affected sessions (password reset or direct session revocation), disable compromised staff accounts, and rotate database/SMTP credentials.
2. **Preserve:** retain audit logs, request logs, database snapshots, and upload metadata. Do not edit audit rows.
3. **Assess:** identify affected accounts, content, and private fields. Student ID and email exposure must be treated as high severity.
4. **Notify:** follow the institution's and applicable law's notification requirements. Notify affected members with concrete remediation steps.
5. **Remediate:** patch the defect, add a regression test, and review adjacent authorization paths.
6. **Review:** record the cause, timeline, and follow-up work in `docs/ROADMAP.md` and the changelog.

A public deployment should define an on-call contact, a security mailbox, and a maximum response time before launch.

---

## 12. Production security checklist

- [ ] `NODE_ENV=production`
- [ ] HTTPS terminated with a valid certificate; HTTP redirects to HTTPS
- [ ] `WEB_ORIGIN` and `API_PUBLIC_ORIGIN` set to the real HTTPS origin
- [ ] `CORS_ORIGINS` contains only intentional additional origins
- [ ] `TRUST_PROXY` matches the actual proxy chain
- [ ] Strong, unique database credentials; network access restricted
- [ ] `DATABASE_URL` points at managed PostgreSQL with backups and PITR
- [ ] TLS certificate verification enabled; `DATABASE_SSL_CA` set if the provider uses a private CA; `sslmode=no-verify` absent
- [ ] `AUTO_MIGRATE=false` unless deliberately running the first migration at boot
- [ ] Upload volume persisted, encrypted, and backed up with the database
- [ ] Orphan-media cleanup scheduled after a successful dry run
- [ ] `/api/health` reports healthy with the production upload volume mounted
- [ ] `APP_BASE_URL` is the real HTTPS web origin used in email links
- [ ] SMTP configured with authenticated TLS (465 implicit or 587 STARTTLS); port 25 unused
- [ ] `SMTP_USERNAME`/`SMTP_PASSWORD` are provider-issued, not mailbox passwords
- [ ] `MAIL_FROM_ADDRESS` belongs to a provider-verified domain
- [ ] `EMAIL_OUTBOX_ENCRYPTION_KEY` is 32 bytes in the secret manager
- [ ] `EMAIL_OUTBOX_WORKER_ENABLED=true`
- [ ] SPF, DKIM, and DMARC published from exact provider values
- [ ] `npm run mail:check` passes and a controlled `mail:smoke` was received
- [ ] `EXPOSE_DEV_EMAIL_LINKS=false`
- [ ] `DISABLE_RATE_LIMIT=false`
- [ ] `AUTO_SEED=false`; demo accounts absent
- [ ] Administrator accounts use unique passwords and are reviewed
- [ ] Platform logs retained and access-controlled
- [ ] `npm audit` reviewed; critical/high advisories triaged
- [ ] `npm run check` passes on the release commit
- [ ] Privacy notice, retention schedule, and deletion process published
