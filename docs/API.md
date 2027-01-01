# Qonnect API Reference

**Base URL:** `/api/v1`  
**Health:** `GET /api/health` (outside the version prefix)  
**Content type:** `application/json` unless noted  
**Authentication:** opaque session cookie named `qonnect_session`  
**Last updated:** 26 December 2026

---

## 1. Authentication model

Qonnect uses server-side sessions, not bearer JWTs.

1. `POST /auth/login` or `POST /auth/verify-email` returns:

   ```http
   Set-Cookie: qonnect_session=<opaque-token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000
   ```

2. Browser requests send the cookie automatically when the client uses `credentials: 'include'`.
3. The API stores only a SHA-256 hash of the token in `auth_sessions`.
4. Logout, password reset, password change, or session revocation invalidates server-side records immediately.
5. In production the cookie is also `Secure`; the API expects HTTPS.

### Access levels

| Level | Meaning |
|---|---|
| **Public** | No session required. An optional session personalises `hasUpvoted`, edit flags, and hidden-media access. |
| **Authenticated** | Valid session required, regardless of account status. Used for own settings, notifications, and profile management. |
| **Participant** | Authenticated and `account_status = active`. Required for all community writes. |
| **Faculty** | Participant + role `faculty` + `faculty_status = approved`. |
| **Moderator** | Participant + role `moderator` or `admin`. |
| **Admin** | Participant + role `admin`. |

When a cookie is missing, expired, or revoked, protected routes return `401 UNAUTHORIZED`. When the account exists but is pending/rejected/suspended, writes return `403 ACCOUNT_INACTIVE` with a state-specific message.

### CSRF and origins

- Cookies are `SameSite=Lax` and `httpOnly`.
- Every state-changing browser request with an `Origin` header must match the request origin or an allowlisted `CORS_ORIGINS` entry.
- In production, requests that omit both `Origin` and `Referer` are rejected. Development and test tooling may omit them for non-browser clients; `Sec-Fetch-Site: cross-site` is rejected everywhere.
- CORS is credential-aware and allowlisted. Unknown origins receive no CORS approval.
- Non-browser tools that omit `Origin` cannot use a browser's cookie jar.

---

## 2. Error format

All expected failures use one shape:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted information.",
    "fields": {
      "password": "Use at least 8 characters."
    }
  }
}
```

`fields` is present when a specific input can be identified.

| Code | Status | Meaning |
|---|---:|---|
| `VALIDATION_ERROR` | 400 | Zod request validation failed; see `fields` |
| `BAD_REQUEST` | 400 | Business rule rejected the request; may include `fields` |
| `TOKEN_ALREADY_USED` | 400 | Verification token was already consumed; sign in instead |
| `INVALID_EMAIL_DOMAIN` | 400 | Registration email is outside the configured UIU domains |
| `INVALID_JSON` | 400 | Malformed JSON body |
| `UPLOAD_ERROR` | 400 | File too large or multipart processing failed |
| `UNAUTHORIZED` | 401 | No valid session |
| `INVALID_CREDENTIALS` | 401 | Login email/password mismatch (generic by design) |
| `FORBIDDEN` | 403 | Authenticated but not allowed |
| `ACCOUNT_INACTIVE` | 403 | Account status blocks community participation |
| `NOT_FOUND` | 404 | Resource or endpoint unavailable |
| `CONFLICT` | 409 | Duplicate or already-reviewed resource |
| `RATE_LIMITED` | 429 | Request budget exhausted |
| `INTERNAL_ERROR` | 500 | Unexpected failure; details are logged server-side only |

Unexpected errors never include stack traces, SQL, secrets, or private user data.

### Rate limits

| Scope | Limit |
|---|---|
| `POST /auth/login`, `POST /auth/register` | 20 per 15 minutes per IP |
| Forgot/reset/verify/resend endpoints | 20 per hour per IP |
| Verification resend, per account | 60-second cooldown; 5 sends per hour |
| `POST /media` | 40 per hour per IP |
| General `/api/v1` writes | 900 per 15 minutes per IP (reads skipped) |

Media `GET` requests are cached and skipped by the upload bucket.

`standardHeaders: draft-7` is enabled. `DISABLE_RATE_LIMIT=true` is only for tests.

---

## 3. Response conventions

- Timestamps are ISO 8601 strings.
- IDs are UUID strings.
- Database snake_case is mapped to camelCase DTOs; rows are never returned directly.
- Lists that can grow are paginated or capped.
- Boolean capability flags are computed server-side for the current viewer (for example `canEdit`, `canAccept`, `canFacultyVerify`).
- Deleting a post, comment, or answer returns `204 No Content` and changes status to `removed`.
- All `/api` responses default to `Cache-Control: no-store`, `Pragma: no-cache`, and `X-Robots-Tag: noindex`. Published media overrides this with a long-lived public cache policy; private media uses `private, no-store`.
- Text responses are gzip/deflate compressed when the client accepts it and the body exceeds 1 KB.

---

## 4. Health

### `GET /api/health`

**Access:** Public (60-second rate limit: 120 requests/IP; aggregate status only)

```json
{
  "status": "ok",
  "database": "postgres",
  "checks": {
    "database": "ok",
    "storage": "ok",
    "mail": "ok",
    "outbox": "ok"
  },
  "time": "2026-12-26T10:00:00.000Z"
}
```

`database` is `postgres` or `pglite`. The endpoint runs `SELECT 1` and verifies that `UPLOAD_DIR` is readable and writable; a database or storage failure returns 500. Production refuses to start without `DATABASE_URL`, so `pglite` is not expected there.

Mail is reported separately so a provider outage does not crash-loop the service: `checks.mail` becomes `degraded` while core readiness stays green, and queued mail retries. `checks.outbox` reports `attention` when dead-lettered rows exist. Public health responses deliberately omit provider modes, error codes, and queue counts; the endpoint never includes recipients, tokens, message bodies, credentials, or provider diagnostic text. `/api/health/ready` returns `ready` only when mail verifies, otherwise `degraded`; `/api/health/live` is a minimal liveness probe without database work.

Operational mail and outbox detail is available from the admin-only diagnostics endpoint described under Administration.

---

## 5. Authentication

### `POST /auth/register`

**Access:** Public

```json
{
  "displayName": "Nusrat Jahan",
  "email": "nusrat@uiu.ac.bd",
  "studentId": "011-241-042",
  "password": "QonnectDemo!24",
  "departmentId": "uuid",
  "academicSessionId": "uuid-or-null",
  "acceptedGuidelines": true
}
```

Rules:

- Email must end with a configured domain (`uiu.ac.bd` by default).
- Email and normalized student ID must be unique.
- Password: 8–72 characters, at least one lowercase, uppercase, and number.
- Student ID: 4–24 letters/numbers/hyphens, normalized to uppercase.
- Display name: 2–60 characters.
- Department must belong to UIU; session must belong to UIU when supplied.

**201**

```json
{
  "message": "Registration received. A confirmation email is queued for delivery to your UIU inbox.",
  "email": "nusrat@uiu.ac.bd",
  "emailDelivery": "queued",
  "deliveryId": "uuid",
  "retryAfterSeconds": 60
}
```

The account, verification token, and encrypted outbox event are committed atomically. `deliveryId` is the opaque registration event used by `GET /auth/email-delivery/:eventId`; it is not a token and grants no account access.

In development with `EXPOSE_DEV_EMAIL_LINKS=true`, the response also contains `devVerificationUrl` (one-time link). This field is absent when the dev exposure flag is off or in production.

Common errors: `409` duplicate email/student ID, `400 INVALID_EMAIL_DOMAIN`, `400 VALIDATION_ERROR`.

---

### `POST /auth/verify-email`

**Access:** Public

```json
{ "token": "<raw-token-from-email>" }
```

**200**

```json
{
  "message": "Email confirmed. Your student ID is now awaiting administrator review.",
  "user": { "id": "uuid", "handle": "nusrat", "accountStatus": "pending_student_id_review", "email": "nusrat@uiu.ac.bd", "studentId": "011-241-042" }
}
```

- Consumes the token and all other outstanding verification tokens for the member.
- Sets `email_verified_at`; only advances status from `pending_email_verification`.
- Creates a session cookie and signs the member in.
- Opening `/verify-email?token=…` in the browser does **not** call this endpoint; the page requires an explicit confirmation action. Consumed tokens are removed from the URL/history on success.
- Invalid/expired token: `400 BAD_REQUEST`; already-used token: `400 TOKEN_ALREADY_USED` with a sign-in path when the email is already confirmed.

---

### `GET /auth/email-delivery/:eventId`

**Access:** Public, opaque UUID

```json
{
  "delivery": {
    "status": "retrying",
    "attempts": 2,
    "lastError": "transient",
    "retryAfterSeconds": 34,
    "updatedAt": "2026-12-11T12:00:00.000Z"
  }
}
```

Statuses: `queued`, `retrying`, `sending`, `accepted`, `failed`, `cancelled`. The response never includes the recipient, token, SMTP response body, or credentials. `accepted` means the relay accepted the message; it does not guarantee inbox placement. Malformed or unknown ids return a generic `404`.

---

### `POST /auth/resend-verification`

**Access:** Public

```json
{ "email": "nusrat@uiu.ac.bd" }
```

**202**

```json
{
  "message": "If that address needs confirmation, a new confirmation email will be queued. Delivery is retried automatically if the mail service is briefly unavailable.",
  "retryAfterSeconds": 60
}
```

The response is intentionally identical whether the address is unknown, already verified, in cooldown, or at the hourly cap. A new token is issued only for eligible `pending_email_verification` accounts; the old token and its queued email are cancelled. No account-specific `deliveryId` is returned. In development, `devVerificationUrl` may appear when a new link was issued.

---

### `POST /auth/login`

**Access:** Public

```json
{ "email": "nusrat@uiu.ac.bd", "password": "QonnectDemo!24" }
```

**200**

```json
{
  "user": {
    "id": "uuid",
    "email": "nusrat@uiu.ac.bd",
    "handle": "nusrat",
    "displayName": "Nusrat Jahan",
    "role": "student",
    "accountStatus": "active",
    "facultyStatus": "none",
    "emailVerified": true,
    "studentId": "DEMO-24001",
    "permissions": {
      "canParticipate": true,
      "canModerate": false,
      "canAdminister": false,
      "canFacultyVerify": false
    },
    "unreadNotifications": 3
  }
}
```

- Wrong credentials: `401 INVALID_CREDENTIALS` with the generic message “Email or password is incorrect.”
- Sets the session cookie.
- Updates `last_login_at`.
- Pending accounts may sign in to read and complete onboarding; writes remain blocked.

---

### `POST /auth/logout`

**Access:** Public (session optional)

**204 No Content.** Revokes the current session when present and clears the cookie.

---

### `GET /auth/me`

**Access:** Authenticated

**200**

```json
{ "user": { "id": "uuid", "email": "…", "studentId": "…", "accountStatus": "active", "permissions": { "canParticipate": true } } }
```

Refreshes from the database on every request so an administrator's approval/rejection takes effect without a new login. The full shape is `CurrentUser` in `packages/shared/src/types.ts`.

---

### `POST /auth/forgot-password`

**Access:** Public

```json
{ "email": "nusrat@uiu.ac.bd" }
```

**202**

```json
{ "message": "If an account exists for that email, a password reset link has been queued." }
```

- A hashed, single-use token with a 1-hour lifetime is created when the account exists; its event is queued durably.
- In development, `devResetUrl` may be returned.
- The message does not reveal whether the email is registered.

---

### `POST /auth/reset-password`

**Access:** Public

```json
{
  "token": "<raw-token>",
  "password": "NewQonnect!24"
}
```

**200**

```json
{ "message": "Your password has been updated. Sign in with the new password." }
```

- Consumes all outstanding reset tokens for the member.
- Revokes every session.
- Clears the cookie.
- Invalid/expired token: `400 BAD_REQUEST`.

---

## 6. Academic structure

### `GET /academic/structure`

**Access:** Public

**200**

```json
{
  "university": { "id": "uuid", "name": "United International University", "slug": "uiu" },
  "departments": [
    { "id": "uuid", "universityId": "uuid", "name": "Computer Science & Engineering", "code": "CSE", "slug": "cse-computer-science-engineering", "description": "…", "subjectCount": 5 }
  ],
  "sessions": [
    { "id": "uuid", "universityId": "uuid", "name": "Fall 2026", "term": "Fall", "year": 2026, "isCurrent": true }
  ],
  "subjects": [
    { "id": "uuid", "slug": "cse-2214-data-structures-algorithms", "code": "CSE 2214", "name": "Data Structures & Algorithms", "description": "…", "department": { "id": "uuid", "name": "Computer Science & Engineering", "code": "CSE" }, "postCount": 4, "questionCount": 2 }
  ]
}
```

This is the primary source for registration, composer, filters, and subject navigation.

### `GET /departments`

**Access:** Public. **200:** `{ "departments": [ ... ] }`

### `GET /sessions`

**Access:** Public. **200:** `{ "sessions": [ ... ] }`

### `GET /subjects`

**Access:** Public

Query: `q` (≤120), `department` (department slug), `limit` (1–200, default 100).

**200:** `{ "subjects": [ ... ] }`

### `GET /subjects/:slug`

**Access:** Public

**200**

```json
{ "subject": { "id": "uuid", "slug": "…", "code": "CSE 2214", "name": "…", "department": { "id": "uuid", "name": "…", "code": "CSE" }, "postCount": 4, "questionCount": 2 } }
```

Unknown slug: `404 NOT_FOUND`.

---

## 7. Public overview

### `GET /public/overview`

**Access:** Public. Live counts and featured content for the landing page.

**200**

```json
{
  "stats": { "members": 42, "posts": 18, "answers": 12, "subjects": 8, "facultyVerified": 3 },
  "featured": [ { "id": "uuid", "type": "question", "title": "…", "excerpt": "…", "upvoteCount": 7 } ],
  "subjects": [ { "id": "uuid", "code": "CSE 2214", "name": "Data Structures & Algorithms", "slug": "…" } ]
}
```

Only active members and published content are counted. `featured` uses the popular feed expression, limited to three posts. No counts are cached or fabricated.

---

## 8. Members and profiles

### `GET /users`

**Access:** Public. People search over active members.

Query: `q` (≤120, default empty), `limit` (1–30, default 12).

**200:** `{ "users": [PublicUser] }`

Public fields include id, handle, display name, role, faculty status, bio, department, session, and join date. Email and student ID are absent.

### `PATCH /users/me`

**Access:** Authenticated (any account status)

```json
{
  "displayName": "Nusrat Jahan",
  "handle": "nusrat",
  "bio": "CSE student. Learning in public.",
  "departmentId": "uuid",
  "academicSessionId": "uuid-or-null"
}
```

**200:** `{ "user": CurrentUser, "message": "Profile updated." }`

- Handle: 3–24 chars, lowercase letters/numbers/hyphens/underscores, reserved names blocked.
- Bio: ≤280 chars.
- Department/session must belong to the member's university.
- Duplicate handle: `409 CONFLICT` with `fields.handle`.

### `POST /users/me/password`

**Access:** Authenticated

```json
{ "currentPassword": "QonnectDemo!24", "newPassword": "NewQonnect!24" }
```

**200:** `{ "message": "Password changed. Other sessions have been signed out." }`

Wrong current password: `400 BAD_REQUEST` with `fields.currentPassword`. The current browser session is preserved; other sessions are revoked. Any outstanding password-reset tokens are marked used in the same transaction and queued reset emails are cancelled, so a link requested before the change cannot later replace the new password.

### `POST /users/me/sessions/revoke`

**Access:** Authenticated

**200:** `{ "message": "All other sessions have been signed out." }`

### `GET /users/:handle`

**Access:** Public

**200**

```json
{
  "user": { "id": "uuid", "handle": "nusrat", "displayName": "Nusrat Jahan", "role": "student", "facultyStatus": "none", "bio": "…", "department": { "id": "uuid", "name": "…", "code": "CSE" }, "academicSession": { "id": "uuid", "name": "Fall 2026", "term": "Fall", "year": 2026 }, "joinedAt": "2026-08-01T…" },
  "stats": { "posts": 3, "answers": 1, "comments": 2, "upvotesReceived": 9, "acceptedAnswers": 1, "facultyVerifiedAnswers": 1 }
}
```

Stats are computed from published content. Unknown handle: `404`.

### `GET /users/:handle/answers`

**Access:** Public

**200**

```json
{
  "answers": [
    {
      "id": "uuid",
      "excerpt": "Use an iterative depth-first search…",
      "postId": "uuid",
      "postTitle": "How do I detect a cycle…",
      "postType": "question",
      "subject": { "id": "uuid", "slug": "…", "code": "CSE 2214", "name": "Data Structures & Algorithms" },
      "isAccepted": true,
      "isFacultyVerified": false,
      "correctCount": 4,
      "createdAt": "2026-12-02T…"
    }
  ]
}
```

---

## 9. Posts and feeds

### `GET /posts`

**Access:** Public (session personalises flags)

| Query | Values | Default |
|---|---|---|
| `sort` | `latest`, `popular` | `latest` |
| `type` | `question`, `discussion`, `knowledge`, `image` | all |
| `subject` | subject slug or id | all |
| `department` | department slug | all |
| `session` | session id or name | all |
| `author` | member handle or id | all |
| `q` | ≤120 chars; title, body, tag, subject name/code, author display name | none |
| `page` | integer 1–500 | 1 |
| `limit` | integer 1–30 | 10 |

**200**

```json
{
  "posts": [
    {
      "id": "uuid",
      "type": "question",
      "title": "How do I detect a cycle in a directed graph…",
      "excerpt": "During today's lab our DFS visited…",
      "author": { "id": "uuid", "handle": "nusrat", "displayName": "Nusrat Jahan", "role": "student", "facultyStatus": "none" },
      "subject": { "id": "uuid", "slug": "cse-2214-…", "code": "CSE 2214", "name": "Data Structures & Algorithms" },
      "academicSession": { "id": "uuid", "name": "Fall 2026", "term": "Fall", "year": 2026 },
      "images": [],
      "tags": ["cycle-detection", "dfs", "graphs"],
      "upvoteCount": 7,
      "commentCount": 2,
      "answerCount": 3,
      "hasUpvoted": false,
      "isAccepted": true,
      "hasFacultyVerifiedAnswer": true,
      "status": "published",
      "isEdited": false,
      "createdAt": "2026-12-04T…",
      "updatedAt": "2026-12-04T…"
    }
  ],
  "pagination": { "page": 1, "limit": 10, "total": 13, "totalPages": 2 },
  "feed": "latest"
}
```

Only published posts appear. `hasUpvoted`, edit flags, and accepted/verified markers are viewer-aware where applicable. Search treats `%` and `_` literally. Pages beyond the last result return an empty list with the real `total`/`totalPages`, and `page` above 500 is rejected by shared validation.

### `GET /posts/:id`

**Access:** Public; owner/moderator may read a hidden post

**200:** `{ "post": PostDetail }`

`PostDetail` extends `PostSummary` with:

```json
{
  "body": "Full Markdown body",
  "acceptedAnswerId": "uuid-or-null",
  "canEdit": false,
  "canModerate": false,
  "acceptedAnswer": { "...": "Answer or null" },
  "answers": [ { "...": "Answer" } ],
  "comments": [ { "...": "Comment" } ]
}
```

Hidden/removed posts return `404` to the public.

### `POST /posts`

**Access:** Participant

```json
{
  "type": "question",
  "title": "How should I structure a proof by induction?",
  "body": "I can do the base case but the step feels circular…",
  "subjectId": "uuid",
  "academicSessionId": "uuid-or-null",
  "tags": ["proofs", "induction"],
  "imageIds": ["uuid"]
}
```

Validation:

- Title 6–140; body ≤12,000.
- Body minimum 20 chars for text posts, 10 for image posts.
- Image posts require at least one image.
- Up to the configured image cap (default 5).
- Tags: ≤5, 2–24 chars, letters/numbers/`+#.-`, normalized lowercase and de-duplicated.
- Subject and session must belong to the viewer's university; selecting another tenant's subject or session returns `400` with `fields.subjectId` or `fields.academicSessionId`.
- Images must be owned by the author, unattached, and valid.

**201:** `{ "post": PostDetail, "message": "Published to the Qonnect community." }`

### `PATCH /posts/:id`

**Access:** Participant + author

Body: same fields as create except `type` is fixed.

**200:** `{ "post": PostDetail, "message": "Post updated." }`

- Sets `isEdited`.
- Cannot edit hidden/removed content.
- Body length follows the same per-type minimum as creation (20 characters, or 10 for an image caption).
- Image count/uploads are revalidated; tags/media are replaced transactionally.
- Non-author: `403 FORBIDDEN`.

### `DELETE /posts/:id`

**Access:** Participant + author

**204 No Content.** Soft-deletes (`status = removed`) and writes `post.delete` to the audit log. Non-author: `403`. Already hidden/removed: `404`.

### `POST /posts/:id/upvote`

**Access:** Participant

No request body. Toggles the current member's upvote.

**200**

```json
{ "upvoted": true, "count": 8 }
```

- Self-upvote: `400 BAD_REQUEST` (“You cannot upvote your own post.”).
- Unpublished/missing post: `404`.
- Repeated calls toggle; the unique key prevents duplicates.
- Creating an upvote notifies the author; removing it does not.

### `POST /posts/:id/comments`

**Access:** Participant

```json
{ "body": "This explanation finally made the invariant click." }
```

**201**

```json
{
  "comment": {
    "id": "uuid",
    "body": "This explanation finally made the invariant click.",
    "author": { "id": "uuid", "handle": "arif", "displayName": "Arif Chowdhury", "role": "student", "facultyStatus": "none" },
    "status": "published",
    "createdAt": "2026-12-04T…",
    "canEdit": false,
    "canDelete": true
  },
  "message": "Comment added."
}
```

Body 1–2,000 chars. The post author is notified.

### `DELETE /comments/:id`

**Access:** Participant + comment author or moderator/admin

**204 No Content.** Soft-deletes the comment. Moderator removal is audited.

---

## 10. Answers and academic trust

### `POST /posts/:id/answers`

**Access:** Participant

```json
{ "body": "Track three colours: white, grey, and black. A back edge to a grey vertex proves a cycle…" }
```

**201:** `{ "answer": Answer, "message": "Your answer has been posted." }`

Body 10–12,000 chars. Only question posts accept answers (`400` otherwise). The question author is notified.

`Answer` includes the body, author, status, accepted/faculty flags, verifier, verification note, evaluation summary, edit flags, and viewer capabilities:

```json
{
  "id": "uuid",
  "postId": "uuid",
  "body": "…",
  "author": { "id": "uuid", "handle": "arif", "displayName": "Arif Chowdhury", "role": "student", "facultyStatus": "none" },
  "status": "published",
  "isAccepted": false,
  "isFacultyVerified": true,
  "facultyVerifiedAt": "2026-12-03T…",
  "facultyVerifiedBy": { "id": "uuid", "handle": "farhana", "displayName": "Dr. Farhana Rahman", "role": "faculty", "facultyStatus": "approved" },
  "facultyVerificationNote": "Matches the proof in the course notes.",
  "evaluation": {
    "correctCount": 4,
    "incorrectCount": 0,
    "currentUserVerdict": null,
    "currentUserExplanation": null,
    "canEvaluate": true
  },
  "isEdited": false,
  "createdAt": "…",
  "updatedAt": "…",
  "canEdit": false,
  "canFacultyVerify": false,
  "canAccept": false
}
```

### `PATCH /answers/:id`

**Access:** Participant + answer author

```json
{ "body": "A corrected explanation…" }
```

**200:** `{ "answer": Answer, "message": "Answer updated." }`. Sets `isEdited`.

### `DELETE /answers/:id`

**Access:** Participant + answer author

**204 No Content.** Soft-deletes; clears `accepted_answer_id` on the parent post if needed.

### `PUT /answers/:id/evaluation`

**Access:** Participant, not the answer author

```json
{ "verdict": "incorrect", "explanation": "The colour reset is missing after the recursive call." }
```

**200:** `{ "answer": Answer, "message": "Evaluation saved." }`

- `verdict`: `correct` | `incorrect`.
- `incorrect` requires a non-empty explanation ≤1,000 chars.
- One row per evaluator/answer; a later call updates the verdict/explanation.
- Own answer: `403`. The answer author is notified when the verdict changes.
- Evaluation does not change upvote or faculty-verification state.

### `POST /answers/:id/accept`

**Access:** Participant + question author

No body. Toggles acceptance.

**200**

```json
{ "acceptedAnswerId": "uuid-or-null", "message": "Answer accepted." }
```

- Only the asker may accept (`403` otherwise).
- Cannot accept one's own answer (`403`).
- Only answers on question posts (`400`).
- Accepting notifies the answer author; unaccepting does not.
- Deleting the accepted answer clears the reference.

### `POST /answers/:id/faculty-verify`

**Access:** Faculty

```json
{ "note": "Matches the course proof and handles back edges correctly." }
```

**200:** `{ "answer": Answer }`

- Records the verifying faculty member, timestamp, and optional note.
- Writes `answer.faculty_verify` to the audit log and notifies the answer author.
- Students, moderators, and admins without faculty status receive `403`. Faculty cannot verify their own answers (`403`), and `canFacultyVerify` is false on their own answer DTOs.

### `DELETE /answers/:id/faculty-verify`

**Access:** The faculty member who verified it or an administrator

**200:** `{ "answer": Answer }`. Clears verifier, timestamp, and note; writes `answer.faculty_unverify`.

---

## 11. Media

### `POST /media`

**Access:** Participant  
**Content type:** `multipart/form-data`

| Part | Type | Notes |
|---|---|---|
| `image` | file | One file; JPEG, PNG, or WebP; ≤10 MB default |
| `altText` | text | Optional, ≤180 chars |

```bash
curl -X POST http://localhost:4000/api/v1/media \
  -b cookies.txt \
  -F "image=@diagram.png" \
  -F "altText=DFS colour states on a directed graph"
```

**201**

```json
{
  "media": {
    "id": "uuid",
    "url": "/api/v1/media/uuid",
    "thumbUrl": "/api/v1/media/uuid/thumb",
    "width": 1600,
    "height": 900,
    "altText": "DFS colour states on a directed graph"
  }
}
```

- Validates the actual image signature, not the extension or client MIME type.
- Re-encodes to WebP, strips metadata/GPS, normalises orientation, resizes to ≤2400 px and creates a ≤900 px thumbnail.
- Unattached uploads are private to the uploader.
- `400 UPLOAD_ERROR` for size/multipart failures; `400 BAD_REQUEST` for unreadable/non-image content.
- Rate limit: 40 uploads/hour/IP.

### `GET /media/:id` and `GET /media/:id/thumb`

**Access:** Public when attached to a published post; otherwise owner or moderator only

Returns `image/webp` bytes.

- Published media: `Cache-Control: public, max-age=31536000, immutable`.
- Private media: `Cache-Control: private, no-store`.
- Unauthorised/unattached media returns `404` (does not reveal existence).
- Missing file returns `404 NOT_FOUND` as JSON with `Content-Type: application/json` and `Cache-Control: no-store`; the prepared immutable WebP headers are removed before the error is sent.

---

## 12. Reports

### `POST /reports`

**Access:** Participant

```json
{
  "targetType": "post",
  "targetId": "uuid",
  "reason": "misleading",
  "details": "The accepted conclusion is wrong for directed graphs."
}
```

`targetType`: `post` | `comment` | `answer`.  
`reason`: `spam` | `harassment` | `misleading` | `duplicate` | `inappropriate` | `privacy` | `other`.  
`details`: optional ≤800; required for `other`.

**201**

```json
{ "message": "Report received. A moderator will review it." }
```

- Target must be publicly available.
- Cannot report your own content.
- Duplicate open report by the same member for the same target: `409 CONFLICT`.

---

## 13. Notifications

### `GET /notifications`

**Access:** Authenticated

**200**

```json
{
  "notifications": [
    {
      "id": "uuid",
      "type": "answer",
      "message": "Arif Chowdhury answered your question “How do I detect a cycle…?”.",
      "postId": "uuid",
      "postTitle": "How do I detect a cycle…?",
      "actor": { "id": "uuid", "handle": "arif", "displayName": "Arif Chowdhury", "role": "student", "facultyStatus": "none" },
      "isRead": false,
      "createdAt": "2026-12-04T…"
    }
  ],
  "unreadCount": 3
}
```

Latest 50 notifications, newest first. The actor may be null if the account was deleted; the post may be null for account-level notices.

### `POST /notifications/read-all`

**Access:** Authenticated

**200:** `{ "message": "All notifications marked as read." }`

### `POST /notifications/:id/read`

**Access:** Authenticated + owner

**200:** `{ "message": "Notification marked as read." }`

The update is scoped by `user_id`; another member's notification ID silently updates nothing but returns the same message.

---

## 14. Administration

All admin routes return `403 FORBIDDEN` for insufficient roles. Moderator routes are available to moderators and admins; admin routes are admin-only.

### `GET /admin/stats`

**Access:** Moderator

**200**

```json
{
  "stats": {
    "students": 9,
    "pendingStudents": 1,
    "posts": 13,
    "answers": 8,
    "openReports": 2,
    "faculty": 1,
    "comments": 11
  }
}
```

### `GET /admin/diagnostics`

**Access:** Admin

**200:** database kind, cached mail health (`mode`, `configured`, `ok`, `checkedAt`, `errorCode`), outbox counters (`queued`, `processing`, `accepted`, `failed`, `cancelled`, `due`, `oldestPendingAt`), process uptime, and server time.

This replaces the operational detail that public health probes used to expose. It is still free of recipients, payloads, tokens, and credentials.

### `GET /admin/reports`

**Access:** Moderator

Query: `status=open|resolved|dismissed|all` (default `open`).

**200:** `{ "reports": [Report] }`, newest first, maximum 100. Includes target preview/status, reporter, reviewer, timestamps, and resolution note.

### `POST /admin/reports/:id/resolve`

**Access:** Moderator

```json
{ "status": "resolved", "note": "Reviewed and handled by the moderation team." }
```

**200:** `{ "message": "Report resolved." }`

- `status`: `resolved` | `dismissed`; note 3–500 chars.
- Only open reports can be reviewed (`409` otherwise).
- Notifies the reporter and writes `report.resolve` to the audit log.

### `POST /admin/content/:type/:id`

**Access:** Moderator

`type`: `post` | `comment` | `answer`.

```json
{ "action": "hide", "note": "Hidden while the report is reviewed." }
```

**200:** `{ "message": "Content hidden." }`

- `action`: `hide` | `restore` | `remove`; note 3–500 chars.
- Repeating the current state returns `400 BAD_REQUEST`.
- Open reports for the target are resolved automatically.
- Notifies the author and reporters; records a moderation action and audit entry.
- Hidden/removed content is excluded from public reads.

### `GET /admin/students`

**Access:** Admin

Query: `status=pending_email_verification|pending_student_id_review|active|rejected|suspended|all` (default `pending_student_id_review`).

**200**

```json
{
  "students": [
    {
      "id": "uuid",
      "handle": "tasnim",
      "displayName": "Tasnim Noor",
      "email": "pending@uiu.ac.bd",
      "studentId": "DEMO-24009",
      "accountStatus": "pending_student_id_review",
      "department": "Computer Science & Engineering",
      "createdAt": "…",
      "emailVerifiedAt": "…"
    }
  ]
}
```

This is the only endpoint that returns another member's student ID, and it is admin-only.

### `POST /admin/students/:id/review`

**Access:** Admin, not self

```json
{ "decision": "approve", "note": "ID matches the university record." }
```

**200:** `{ "message": "Student verified and activated." }`

- `decision`: `approve` | `reject`; optional note ≤500.
- Target must be `pending_student_id_review` (`409` otherwise).
- Self-review: `403`.
- Notifies the member and writes `student.verification_approve|reject`.

### `GET /admin/faculty`

**Access:** Admin

**200:** `{ "faculty": [AdminFaculty] }` including role, faculty status, department, join date, and latest review note.

### `POST /admin/faculty/grant`

**Access:** Admin

```json
{ "handle": "arif", "note": "Verified course instructor for the department." }
```

**200:** `{ "message": "Faculty nomination created and awaiting approval." }`

- Target must be an active member.
- Already-approved faculty: `409`.
- Sets role `faculty`, status `pending`, records an approval row, notifies the member, and audits `faculty.grant_pending`.

### `POST /admin/faculty/:id/review`

**Access:** Admin, not self

```json
{ "decision": "approve", "note": "Nomination confirmed." }
```

**200:** `{ "message": "Faculty approved." }`

- `approve` requires a pending/current `faculty` role; `revoke` requires an approved record.
- Approving sets role `faculty`, status `approved`; revoking sets role `student`, status `revoked`.
- The status transition is guarded in the `UPDATE ... WHERE`, so a stale tab or second administrator cannot duplicate an approval or revoke a pending nomination; the losing request receives `409`.
- Writes history, notification, and audit entry.

### `POST /admin/departments`

**Access:** Admin

```json
{
  "name": "Computer Science & Engineering",
  "code": "CSE",
  "description": "Optional ≤500 characters."
}
```

**201:** `{ "message": "Department created." }` Duplicate code: `409`.

### `POST /admin/sessions`

**Access:** Admin

```json
{ "name": "Fall 2026", "term": "Fall", "year": 2026, "isCurrent": true }
```

**201:** `{ "message": "Academic session created." }`

- `isCurrent=true` clears the previous current session for UIU in the same transaction.
- Duplicate name: `409`.

### `POST /admin/subjects`

**Access:** Admin

```json
{
  "departmentId": "uuid",
  "code": "CSE 2214",
  "name": "Data Structures & Algorithms",
  "description": "Optional."
}
```

**201:** `{ "message": "Subject created." }`. Duplicate code within the department: `409`.

### `GET /admin/audit`

**Access:** Admin

**200**

```json
{
  "entries": [
    {
      "id": "uuid",
      "action": "student.verification_approve",
      "entityType": "user",
      "entityId": "uuid",
      "actor": { "id": "uuid", "handle": "ayesha", "displayName": "Ayesha Karim", "role": "admin", "facultyStatus": "none" },
      "metadata": { "note": "ID matches the university record.", "previousStatus": "pending_student_id_review" },
      "createdAt": "2026-12-04T…"
    }
  ]
}
```

Latest 100 entries, newest first.

---

## 15. Representative cURL flows

### Register and verify in development

```bash
curl -sS -X POST http://localhost:4000/api/v1/auth/register \
  -H 'Content-Type: application/json' \
  -d '{
    "displayName":"Test Student",
    "email":"test.student@uiu.ac.bd",
    "studentId":"011-241-999",
    "password":"QonnectTest!24",
    "departmentId":"<department-uuid>",
    "acceptedGuidelines":true
  }'
# response includes devVerificationUrl when exposeDevEmailLinks is on

curl -sS -c cookies.txt -X POST http://localhost:4000/api/v1/auth/verify-email \
  -H 'Content-Type: application/json' \
  -d '{"token":"<token-from-url>"}'
```

### Login and create a post

```bash
curl -sS -c cookies.txt -X POST http://localhost:4000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"nusrat@uiu.ac.bd","password":"QonnectDemo!24"}'

curl -sS -b cookies.txt -X POST http://localhost:4000/api/v1/posts \
  -H 'Content-Type: application/json' \
  -d '{
    "type":"knowledge",
    "title":"A short note on three-colour DFS",
    "body":"Track white, grey, and black vertices. A back edge to grey proves a cycle in a directed graph.",
    "subjectId":"<subject-uuid>",
    "tags":["graphs","dfs"],
    "imageIds":[]
  }'
```

### Upvote and comment

```bash
curl -sS -b cookies.txt -X POST http://localhost:4000/api/v1/posts/<post-id>/upvote
curl -sS -b cookies.txt -X POST http://localhost:4000/api/v1/posts/<post-id>/comments \
  -H 'Content-Type: application/json' \
  -d '{"body":"This is the explanation I needed."}'
```

---

## 16. Contract sources

- Request validation: `packages/shared/src/schemas.ts`
- Response DTOs: `packages/shared/src/types.ts`
- Enum values and limits: `packages/shared/src/constants.ts`
- Route implementations: `apps/api/src/routes/*.ts`
- Integration examples: `apps/api/tests/*.test.ts`

The shared schemas are the authoritative validation rules for both browser and server.
