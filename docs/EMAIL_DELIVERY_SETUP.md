# Qonnect — Email Delivery Setup

**Audience:** the deployment owner/operator.  
**Purpose:** configure authenticated SMTP, durable verification/reset delivery, sender authentication, and the operational checks that must pass before Qonnect is considered email-ready.  
**Related:** [EMAIL_DELIVERY_AUDIT.md](./EMAIL_DELIVERY_AUDIT.md) describes the implementation and evidence.

> **No real credentials or DNS values are included here.** Every `example`, `<placeholder>`, and provider field must be replaced with values issued by your chosen email provider and your DNS zone. Do not copy a value from this document into production.

---

## 1. What the application provides

- Transactional verification and password-reset email through Nodemailer over authenticated TLS.
- A durable PostgreSQL outbox written in the same transaction as the user and token.
- AES-256-GCM encryption of the token-bearing payload, bound to the outbox row.
- An in-process worker with leases, retries, exponential backoff + jitter, dead-lettering, and cleanup.
- Single-use, expiring, hashed verification/reset tokens.
- Explicit POST confirmation on the verification page; opening a link never consumes it.
- Resend cooldown and hourly cap, with enumeration-safe responses.
- Honest delivery states in the UI: queued, retrying, sending, accepted, failed, cancelled.
- Fail-closed production validation: no console/mock fallback, no insecure TLS, no missing key.

---

## 2. Owner prerequisites

Complete these before running the acceptance test:

1. **Choose a transactional email provider** that offers SMTP submission and a verified sending domain.
2. **Verify the sending domain** in the provider dashboard (or verify an allowed subdomain, if your provider supports it).
3. **Generate SMTP credentials** dedicated to this application. Do not use a human mailbox password unless the provider explicitly supports it.
4. **Obtain the exact SPF, DKIM, and DMARC values** from the provider. They are account- and selector-specific.
5. **Have DNS access** to publish those records and the ability to wait for propagation.
6. **Choose a controlled test mailbox** you own (not a real student) for the smoke test and registration acceptance.
7. **Provide the production HTTPS URL** for the web app, e.g. `https://qonnect.example.edu`.
8. **Store secrets in the deployment secret manager**, not in a committed file.

---

## 3. Environment reference

Production startup exits with a configuration error if a mandatory value is missing or contradictory.

### 3.1 Application and database

| Variable | Production requirement | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Enables production validation and disables development sinks. |
| `DATABASE_URL` | **Required** | PostgreSQL connection string. PGlite is refused in production. |
| `DATABASE_SSL_CA` | Optional | Path to a PEM CA bundle for a managed PostgreSQL server. |
| `WEB_ORIGIN` | **HTTPS required in production** | Browser origin; also the fallback for link generation. |
| `APP_BASE_URL` | **HTTPS required in production** | Absolute base for verification/reset links. Set it explicitly. |
| `API_PUBLIC_ORIGIN` | Set for split-origin deployments | Public API base and allowed origin. Leave it on the production API origin; the same-origin SPA deployment mainly needs `WEB_ORIGIN`/`APP_BASE_URL`. |
| `PORT` | Optional, default `4000` | API listen port. |
| `TRUST_PROXY` | Set to the number of reverse proxies | Correct client IPs for rate limiting. |
| `AUTO_MIGRATE` | Prefer `false`; run `npm run migrate` in the release step | Startup migration behaviour. |
| `EXPOSE_DEV_EMAIL_LINKS` | Must be `false` | Returning one-time links in API responses is a development aid only. |
| `DISABLE_RATE_LIMIT` | Must be `false` | Rate limiting is mandatory in production. |

### 3.2 SMTP and sender

| Variable | Production requirement | Notes |
|---|---|---|
| `SMTP_HOST` | **Required** | Provider’s submission hostname. |
| `SMTP_PORT` | Required; default `587` | `465` implicit TLS, `587` STARTTLS, or a provider MSA port such as `2525`. Port `25` is rejected. |
| `SMTP_SECURE` | Required to match the port | `true` only for implicit TLS (465). |
| `SMTP_REQUIRE_TLS` | Required to match the port | `true` for 587 STARTTLS; leave false/empty for 465. |
| `SMTP_USERNAME` | **Required** | Provider-issued SMTP username. `SMTP_USER` is an accepted alias. |
| `SMTP_PASSWORD` | **Required** | Provider-issued SMTP password/token. `SMTP_PASS` is an accepted alias. |
| `MAIL_FROM_ADDRESS` | **Required** | A sender address verified by the provider. |
| `MAIL_FROM_NAME` | Optional, default `Qonnect` | Display name; control characters are stripped. |
| `MAIL_REPLY_TO` | Optional | Must be a valid address if set. Use a monitored support address if replies should be read. |
| `MAIL_ENVELOPE_FROM` | Optional | Must be provider-verified if set. Leave empty unless the provider requires a specific return-path. |

`MAIL_FROM` remains supported for development, e.g. `Qonnect <no-reply@qonnect.local>`, but production should use the explicit `MAIL_FROM_NAME` + `MAIL_FROM_ADDRESS`.

### 3.3 Outbox and verification policy

| Variable | Default | Production guidance |
|---|---|---|
| `EMAIL_OUTBOX_ENCRYPTION_KEY` | none | **Required.** 32 bytes as 64 hex characters or base64. Store in the secret manager. |
| `EMAIL_OUTBOX_WORKER_ENABLED` | `true` | Must remain `true`; no external worker is configured. |
| `EMAIL_OUTBOX_MAX_ATTEMPTS` | `6` | Bounded retries; 4–8 is reasonable. |
| `EMAIL_OUTBOX_INTERVAL_MS` | `15000` | Worker poll interval. |
| `EMAIL_OUTBOX_BATCH_SIZE` | `10` | Events per cycle. |
| `EMAIL_OUTBOX_LOCK_SECONDS` | `120` | Lease duration; must exceed normal SMTP send time. |
| `EMAIL_OUTBOX_BACKOFF_BASE_SECONDS` | `30` | Base for exponential backoff. |
| `EMAIL_OUTBOX_BACKOFF_MAX_SECONDS` | `3600` | Backoff ceiling. |
| `EMAIL_VERIFICATION_TOKEN_TTL_MINUTES` | `1440` | 24-hour default; allowed range 5 minutes–7 days. |
| `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS` | `60` | Per-account resend cooldown. |
| `EMAIL_VERIFICATION_MAX_SENDS_PER_HOUR` | `5` | Per-account hourly cap (1–20). |

### 3.4 TLS matrix

| Provider mode | Port | `SMTP_SECURE` | `SMTP_REQUIRE_TLS` | Result |
|---|---|---|---|---|
| Implicit TLS | `465` | `true` | `false` / empty | TLS before SMTP commands. |
| STARTTLS submission | `587` | `false` | `true` | SMTP greeting, EHLO, required STARTTLS, auth, submission. |
| Provider alternate MSA | e.g. `2525` | as documented | as documented | Accepted only when encryption is explicitly required. |
| Direct-to-MX / unauthenticated relay | `25` | — | — | **Rejected.** Use the provider’s authenticated submission port. |

The transport also sets `rejectUnauthorized: true`, minimum TLS 1.2, pooled connections, and SMTP debug logging off.

---

## 4. Development vs production

| Behaviour | Development/test | Production |
|---|---|---|
| No `SMTP_HOST` | Console sink; no message body or token is logged | **Startup failure** |
| SMTP credentials | Optional | **Required together** |
| Outbox key | Deterministic development key | **Required 32-byte secret** |
| `EXPOSE_DEV_EMAIL_LINKS` | Defaults `true`; links returned in API/UI | Must be `false`; startup failure otherwise |
| `DISABLE_RATE_LIMIT` | Defaults `true` in tests only | Must be `false`; startup failure otherwise |
| Link base | `http://localhost:5173` by default | HTTPS `APP_BASE_URL` required |

Development console lines mask the recipient and never include the link. Use the returned development link from the UI/API only.

---

## 5. Step-by-step setup

### Step 1 — Generate the outbox key

Generate 32 random bytes and keep the output only in the secret manager:

```bash
openssl rand -hex 32
```

The value is 64 hex characters. Base64 for 32 bytes is also accepted. Do not reuse a database password or SMTP password as this key.

### Step 2 — Configure the provider

In the provider dashboard:

1. Add and verify the sending domain (or approved subdomain).
2. Create SMTP credentials dedicated to Qonnect.
3. Copy the provider’s SMTP hostname, port, TLS mode, username, and password.
4. Copy the exact SPF, DKIM, and DMARC records the provider specifies.
5. Note the provider’s sending limits and bounce/complaint handling.

### Step 3 — Set the production environment

Example shape only — replace every placeholder:

```dotenv
NODE_ENV=production
PORT=4000
WEB_ORIGIN=https://qonnect.example.edu
APP_BASE_URL=https://qonnect.example.edu
API_PUBLIC_ORIGIN=https://api.qonnect.example.edu
TRUST_PROXY=1

DATABASE_URL=postgres://<user>:<password>@<host>:5432/<database>
# DATABASE_SSL_CA=/etc/ssl/certs/<provider>-ca.pem

EXPOSE_DEV_EMAIL_LINKS=false
DISABLE_RATE_LIMIT=false
AUTO_MIGRATE=false

SMTP_HOST=smtp.<provider>.example
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USERNAME=<provider-issued-username>
SMTP_PASSWORD=<provider-issued-password>

MAIL_FROM_NAME=Qonnect
MAIL_FROM_ADDRESS=no-reply@<your-verified-domain>
MAIL_REPLY_TO=<monitored-support-address>

EMAIL_OUTBOX_ENCRYPTION_KEY=<64-hex-characters>
EMAIL_OUTBOX_WORKER_ENABLED=true
EMAIL_VERIFICATION_TOKEN_TTL_MINUTES=1440
EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=60
EMAIL_VERIFICATION_MAX_SENDS_PER_HOUR=5
```

Implicit TLS alternative:

```dotenv
SMTP_PORT=465
SMTP_SECURE=true
SMTP_REQUIRE_TLS=false
```

Use one mode, never both.

### Step 4 — Migrate

Run the release migration step before starting the new API:

```bash
npm run migrate
```

Confirm migrations through `004_cleanup_and_review_indexes.sql` have been applied (including `003_email_outbox.sql`). Production should not rely on `AUTO_MIGRATE=true` when multiple instances start together.

### Step 5 — Verify SMTP connectivity and authentication

```bash
npm run mail:check
```

Expected: exit `0`, with JSON showing `"mode": "smtp"`, the correct TLS kind, and `"verified": true`.

This proves the MSA accepted TLS and credentials. It does **not** prove SPF/DKIM/DMARC alignment or inbox placement.

### Step 6 — Send a controlled smoke message

```bash
MAIL_SMOKE_TO=<owner-controlled-mailbox> npm run mail:smoke
```

The script refuses production unless `MAIL_SMOKE_ALLOW_PRODUCTION=true` is explicitly set for a controlled acceptance run. Prefer staging.

Expected: `"submitted": true` with a provider response code. Open the mailbox and inspect the message headers.

### Step 7 — Real registration acceptance

1. Register with a UIU-domain address in a mailbox the owner controls.
2. Confirm the UI shows “queued” and a masked address.
3. Wait for the delivery status to become “accepted by the mail relay.”
4. Open the received link; confirm the page does **not** auto-consume it.
5. Click “Confirm email”; the token is consumed once and removed from the URL.
6. Confirm onboarding shows the email verified and the student ID pending review.
7. Reuse the link and confirm the “already used” state.
8. Request a resend and confirm the cooldown and generic response.

### Step 8 — Inspect authentication results

In the received message’s original headers or the provider’s deliverability view, confirm:

- `SPF: pass` for the envelope sender/domain.
- `DKIM: pass` for the signing domain/selector.
- `DMARC: pass` with the intended alignment.
- The message is not in spam/junk for the controlled mailbox.

Record the date, provider, sending domain, and results in section 10. Do not claim these results until observed.

---

## 6. DNS and sender authentication

Your provider supplies the exact records. The table describes what each record is for and what to ask the provider; it deliberately contains no real values.

| Record | Typical location | What the provider must give you | What to check |
|---|---|---|---|
| SPF | TXT at the sending domain (or provider-specified domain) | The exact `v=spf1 …` value, including include mechanisms | Only one SPF record per domain; stay under the 10-DNS-lookup limit; include the provider’s required mechanism. |
| DKIM | TXT or CNAME at `<selector>._domainkey.<domain>` | The selector, key type, and full record value | Selector matches the provider; record is published exactly; DNS propagation complete. |
| DMARC | TXT at `_dmarc.<domain>` | The policy the owner wants (`p=none`, `quarantine`, or `reject`) plus reporting addresses | Start conservatively if unsure, monitor reports, then tighten. DMARC requires SPF or DKIM alignment. |
| Return-Path / bounce domain | Provider-specific | Whether the provider uses its own bounce domain or a delegated subdomain | Follow the provider’s instructions; do not invent a bounce domain. |
| Domain verification | TXT/CNAME at provider-specified name | Exact verification value | Verify in the provider dashboard before sending. |

**Do not** copy a generic SPF include, a sample DKIM key, or a DMARC address from documentation. Wrong records can break all mail for the domain.

### Deliverability checklist

- [ ] Sending domain verified with the provider.
- [ ] SPF published and passing.
- [ ] DKIM published for the active selector and passing.
- [ ] DMARC published; policy and reporting address chosen by the owner.
- [ ] `MAIL_FROM_ADDRESS` belongs to the verified domain.
- [ ] Envelope sender is provider-approved.
- [ ] Provider account limits are sufficient for expected registrations/resets.
- [ ] Bounce/complaint monitoring has an owner.
- [ ] A controlled mailbox test reached the inbox (not only the spam folder).
- [ ] Links use the production HTTPS `APP_BASE_URL`.

---

## 7. Outbox operations

### Status

```bash
npm run outbox:status
```

Shows aggregate counts (`queued`, `processing`, `accepted`, `failed`, `cancelled`, `due`, oldest pending) and up to 50 failed event ids with attempts and safe error codes. It never prints recipients, tokens, or bodies.

### Health endpoints and diagnostics

- `GET /api/health` — public aggregate status only: `checks.database`, `checks.storage`, `checks.mail`, and `checks.outbox`, plus the database adapter kind. It is rate-limited to 120 requests/minute per IP. A provider outage reports mail as `degraded`; the process stays up so queued mail can retry.
- `GET /api/health/ready` — `ready` when mail is verified, `degraded` otherwise. Public `/api/health/live` is a minimal liveness probe.
- `GET /api/v1/admin/diagnostics` — admin-authenticated operational detail: mail `mode`, `configured`, `ok`, `checkedAt`, `errorCode`, and outbox counters (`queued`, `processing`, `accepted`, `failed`, `cancelled`, `due`, `oldestPendingAt`). It never includes recipients, tokens, payloads, or credentials. Provider modes, error codes, and queue counts are deliberately absent from public health.

### Retry a failed event

```bash
npm run outbox:retry -- <outbox-event-id>
```

Only events whose encrypted payload still exists can be requeued. Permanent failures wipe the payload on purpose; the correct user-facing recovery is a fresh resend after the root cause is fixed.

### Cleanup

The worker cleans up at most every six hours:

- Verification/reset tokens expired for at least 30 days.
- Accepted, cancelled, or failed outbox rows older than 30 days.
- Sessions expired or revoked for at least 30 days.

Failed rows keep their safe error metadata for a 30-day investigation window, then are removed by the same cleanup. Cleanup uses the expiry/revoked-session indexes added in migration `004_cleanup_and_review_indexes.sql`.

### Duplicate behaviour

Delivery is at-least-once. A crash after SMTP acceptance but before the status commit can resend the same message. Verification/reset tokens are single-use, so an old duplicate link cannot be used after the newer flow succeeds. Do not promise exactly-once delivery.

---

## 8. Key rotation

The current implementation supports one active `EMAIL_OUTBOX_ENCRYPTION_KEY`. Rotating it while pending ciphertext exists will make those payloads unreadable; the worker cancels them safely (`payload_unreadable`) rather than sending corrupted data.

Safe rotation procedure:

1. Announce a short mail-delivery maintenance window.
2. Disable the worker (`EMAIL_OUTBOX_WORKER_ENABLED=false`) or stop the API instances.
3. Run `npm run outbox:status`; wait until `queued`, `processing`, and `due` are zero. Use `outbox:retry` only for recoverable events with intact payloads.
4. Replace the key in the secret manager with a newly generated 32-byte value.
5. Restart the service with the new key.
6. Run `npm run mail:check` and a smoke test.
7. Ask any user with a pending expired link to request a fresh resend.

Back up the old key only for the duration of the rotation and destroy it according to the owner’s secret policy. Never commit either key.

---

## 9. Troubleshooting

| Symptom / code | Meaning | Action |
|---|---|---|
| Startup: `SMTP_HOST is required in production` | No SMTP configured. | Set the provider host; console delivery is not allowed. |
| Startup: `SMTP port 465 requires SMTP_SECURE=true` | TLS mode mismatch. | Fix port/TLS pair using the matrix above. |
| Startup: `SMTP port 587 requires SMTP_REQUIRE_TLS=true` | STARTTLS not required. | Set `SMTP_REQUIRE_TLS=true` and `SMTP_SECURE=false`. |
| Startup: `Port 25 is not an authenticated submission port` | Direct-to-MX configuration. | Use the provider’s MSA port. |
| Startup: key error | Key is not 32 bytes or not valid hex/base64. | Regenerate with `openssl rand -hex 32`. |
| `EAUTH` / `ENOAUTH` | Credentials rejected or auth not offered. | Regenerate provider SMTP credentials; confirm the hostname is the submission host; confirm TLS mode. |
| `ETIMEDOUT` / `ECONNECTION` / `ESOCKET` | Network, firewall, or provider outage. | Check egress and provider status; the worker retries transient failures automatically. |
| `SMTP_421` / `SMTP_450` / `SMTP_451` / `SMTP_452` | Transient provider rejection/throttling. | Leave retries enabled; honour provider limits. Check `Retry-After` handling. |
| `SMTP_5xx` | Permanent policy/address/auth failure. | Fix the root cause, then ask the user to resend; the event is dead-lettered. |
| `MAIL_NOT_CONFIGURED` | Delivery attempted with no SMTP host. | Configure SMTP; this cannot succeed in production. |
| `payload_unreadable` | Key rotated or ciphertext tampered with. | Restore the correct key or let the user request a fresh email. |
| `event_expired` / `token_superseded` | The link expired or a newer request replaced it. | User requests a fresh link. |
| Mail accepted but not in inbox | Deliverability, spam, or provider routing issue. | Inspect SPF/DKIM/DMARC and provider logs; relay acceptance is not inbox placement. |
| `npm run mail:smoke` refuses to run | Missing `MAIL_SMOKE_TO` or production guard. | Set a controlled mailbox; use the explicit production flag only for a controlled acceptance run. |

---

## 10. Real acceptance record

Complete this after the owner-run test. Until then, the repository must not claim real delivery.

| Field | Value |
|---|---|
| Date / operator | |
| Provider | |
| SMTP host / port / TLS mode | |
| Verified sending domain | |
| `MAIL_FROM_ADDRESS` | |
| `npm run mail:check` result | |
| `npm run mail:smoke` result | |
| Controlled mailbox provider | |
| Message reached inbox? | |
| SPF result | |
| DKIM result (selector) | |
| DMARC result / policy | |
| Registration link confirmed once? | |
| Reused link rejected? | |
| Resend cooldown observed? | |
| Notes / follow-ups | |

---

## 11. Deployment checklist

### Configuration

- [ ] `NODE_ENV=production`.
- [ ] `DATABASE_URL` set; PGlite not used.
- [ ] `WEB_ORIGIN` and `APP_BASE_URL` are HTTPS and correct.
- [ ] `EXPOSE_DEV_EMAIL_LINKS=false`.
- [ ] `DISABLE_RATE_LIMIT=false`.
- [ ] `SMTP_HOST`, port, TLS mode, username, and password set.
- [ ] `MAIL_FROM_ADDRESS` belongs to the verified domain.
- [ ] `EMAIL_OUTBOX_ENCRYPTION_KEY` is 32 bytes in the secret manager.
- [ ] `EMAIL_OUTBOX_WORKER_ENABLED=true`.
- [ ] `TRUST_PROXY` matches the reverse-proxy topology.

### Release

- [ ] Migrations applied through `004_cleanup_and_review_indexes.sql` (head includes `003_email_outbox.sql`).
- [ ] `npm run typecheck`, `npm run lint`, `npm test` (78/78), and `npm run build` pass.
- [ ] `npm run mail:check` exits 0.
- [ ] Controlled smoke message received.
- [ ] Public `/api/health` reports aggregate `ok`; admin `/api/v1/admin/diagnostics` shows mail verified and no failed outbox events.
- [ ] Logs contain no tokens, bodies, credentials, or full recipient addresses.

### DNS and deliverability

- [ ] SPF published and passing.
- [ ] DKIM published for the active selector and passing.
- [ ] DMARC published and passing with the intended policy.
- [ ] Provider domain verification complete.
- [ ] Bounce/complaint owner assigned.
- [ ] Real registration, confirmation, reuse rejection, and resend cooldown observed.
- [ ] Acceptance record above completed.

### Operations

- [ ] Alerting exists for public `checks.mail: degraded`, `outbox.failed > 0` (from admin diagnostics or `outbox:status`), and repeated outbox retries.
- [ ] A runbook owner knows `outbox:status`, `outbox:retry`, and key rotation.
- [ ] Retention for accepted/cancelled outbox history matches policy.
- [ ] Secret rotation and backup procedures are documented.

---

## 12. Security rules

- Never commit SMTP credentials, database URLs, or the outbox key.
- Never log message bodies, raw tokens, token-bearing URLs, or full recipient addresses.
- Never enable `EXPOSE_DEV_EMAIL_LINKS` in production.
- Never use port 25 or an unauthenticated relay.
- Never disable certificate verification or TLS to “make it work.”
- Never rotate the outbox key with pending payloads without draining.
- Never claim inbox delivery from an SMTP `250` acceptance response alone.
- Treat the development console and development-only links as sensitive local data.

---

## 13. Known limitations

- No bounce/complaint webhook ingestion or suppression list; use the provider’s tooling.
- No distributed rate-limit store; rate limits are per process unless a shared store is added.
- One in-process worker model; multiple instances are safe through row locking, but each instance runs its own worker loop.
- Email delivery UI reports relay state, not final inbox placement.
- Browser E2E automation for the full email journey is not committed; API integration tests and the manual browser walkthrough are the current evidence.
