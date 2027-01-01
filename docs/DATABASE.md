# Qonnect Database

**Engine:** PostgreSQL 14+ in production; embedded PGlite for zero-setup local/testing.  
**Migration:** forward-only SQL files in `apps/api/migrations/` (`001_initial.sql`, `002_targeted_indexes.sql`, `003_email_outbox.sql`, `004_cleanup_and_review_indexes.sql`).  
**IDs:** Application-generated UUID v4 strings stored as `TEXT` for portability.  
**Last updated:** 26 December 2026

---

## 1. Design principles

- **University-scoped from day one.** UIU is the only seeded university and the only registration path, but departments, sessions, and users reference a university so future expansion does not require a schema rewrite.
- **Explicit state machines.** Account, faculty, content, and report states are constrained text values, not ambiguous booleans.
- **Database-enforced invariants.** One upvote per member/post, one evaluation per member/answer, one current session per university, unique emails/handles/student IDs, and one open report per member/target are enforced by constraints.
- **Soft content moderation.** Posts, comments, and answers use `published | hidden | removed`; history and ownership survive moderation.
- **Audit by design.** Trust and moderation decisions create audit rows; notifications are transactional side effects.
- **Data minimisation.** No ID scans, phone numbers, addresses, or institutional records are stored. Student IDs are private and reviewable only by their owner and admins.
- **Portable SQL.** No PostgreSQL-only procedural bodies, extensions, or custom types; the same migrations and queries run on PGlite.

---

## 2. Entity-relationship diagram

```mermaid
erDiagram
    UNIVERSITIES ||--o{ DEPARTMENTS : contains
    UNIVERSITIES ||--o{ ACADEMIC_SESSIONS : schedules
    UNIVERSITIES ||--o{ USERS : enrolls
    DEPARTMENTS ||--o{ SUBJECTS : offers
    DEPARTMENTS ||--o{ USERS : groups
    ACADEMIC_SESSIONS ||--o{ USERS : current_term
    ACADEMIC_SESSIONS ||--o{ POSTS : contextualises

    USERS ||--o{ AUTH_SESSIONS : owns
    USERS ||--o{ EMAIL_VERIFICATION_TOKENS : receives
    USERS ||--o{ PASSWORD_RESET_TOKENS : receives
    USERS ||--o{ POSTS : authors
    USERS ||--o{ COMMENTS : writes
    USERS ||--o{ ANSWERS : writes
    USERS ||--o{ POST_UPVOTES : casts
    USERS ||--o{ ANSWER_EVALUATIONS : evaluates
    USERS ||--o{ FACULTY_APPROVALS : reviewed_in
    USERS ||--o{ REPORTS : files
    USERS ||--o{ MODERATION_ACTIONS : performs
    USERS ||--o{ AUDIT_LOGS : acts
    USERS ||--o{ NOTIFICATIONS : receives

    SUBJECTS ||--o{ POSTS : categorises
    POSTS ||--o{ COMMENTS : has
    POSTS ||--o{ ANSWERS : has
    POSTS ||--o{ POST_UPVOTES : receives
    POSTS ||--o{ MEDIA : attaches
    POSTS }o--o| ANSWERS : accepts
    POSTS ||--o{ POST_TAGS : labelled
    TAGS ||--o{ POST_TAGS : groups

    ANSWERS ||--o{ ANSWER_EVALUATIONS : evaluated
    REPORTS }o--|| USERS : reporter
    REPORTS }o--o| USERS : reviewer

    UNIVERSITIES {
        text id PK
        text name
        text slug UK
        text allowed_email_domains
        timestamptz created_at
    }
    DEPARTMENTS {
        text id PK
        text university_id FK
        text name
        text code
        text slug UK
        text description
    }
    ACADEMIC_SESSIONS {
        text id PK
        text university_id FK
        text name
        text term
        int year
        bool is_current
    }
    USERS {
        text id PK
        text university_id FK
        text email UK
        text password_hash
        text display_name
        text handle UK
        text student_id UK
        text role
        text account_status
        text faculty_status
        text department_id FK
        text academic_session_id FK
        text bio
        timestamptz email_verified_at
        timestamptz last_login_at
    }
    SUBJECTS {
        text id PK
        text department_id FK
        text code
        text name
        text slug UK
        text description
    }
    POSTS {
        text id PK
        text author_id FK
        text subject_id FK
        text academic_session_id FK
        text type
        text title
        text body
        text status
        bool is_edited
        text accepted_answer_id FK
    }
    MEDIA {
        text id PK
        text owner_id FK
        text post_id FK
        text storage_key
        text thumb_key
        text mime_type
        int width
        int height
        int size_bytes
        text alt_text
        int sort_order
    }
    ANSWERS {
        text id PK
        text post_id FK
        text author_id FK
        text body
        text status
        bool is_faculty_verified
        text faculty_verified_by FK
        timestamptz faculty_verified_at
        text faculty_verification_note
        bool is_edited
    }
```

---

## 3. Tables

### 3.1 `universities`

Launch tenant record. `allowed_email_domains` records the institutional policy alongside the identity; runtime registration still checks the configured domain list.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `name` | text | not null |
| `slug` | text | not null, unique |
| `allowed_email_domains` | text | not null |
| `created_at` | timestamptz | default now() |

### 3.2 `departments`

Academic department within a university.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `university_id` | text | FK → universities, `ON DELETE RESTRICT` |
| `name` | text | not null |
| `code` | text | not null |
| `slug` | text | not null, unique |
| `description` | text | nullable |
| `created_at` | timestamptz | default now() |

- `UNIQUE (university_id, code)` prevents duplicate department codes within a university.
- Slug is globally unique for URL routing.

### 3.3 `academic_sessions`

A named term such as “Fall 2026”.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `university_id` | text | FK → universities, restrict |
| `name` | text | not null |
| `term` | text | check in `Spring`, `Summer`, `Fall` |
| `year` | integer | check 2000–2100 |
| `is_current` | boolean | default false |
| `created_at` | timestamptz | default now() |

- `UNIQUE (university_id, name)`.
- Partial unique index `idx_sessions_one_current` ensures at most one current session per university.

### 3.4 `subjects`

A course within a department.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `department_id` | text | FK → departments, restrict |
| `code` | text | not null |
| `name` | text | not null |
| `slug` | text | not null, unique |
| `description` | text | nullable |
| `created_at` | timestamptz | default now() |

- `UNIQUE (department_id, code)`.
- Post counts and question counts are computed at read time, not stored.

### 3.5 `users`

Identity, academic context, role, and account lifecycle.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `university_id` | text | FK → universities, restrict |
| `email` | text | not null, unique (normalised lowercase by the API) |
| `password_hash` | text | not null, bcrypt |
| `display_name` | text | not null |
| `handle` | text | not null, unique |
| `student_id` | text | unique, nullable; normalised uppercase |
| `role` | text | `student`, `faculty`, `moderator`, `admin` |
| `account_status` | text | `pending_email_verification`, `pending_student_id_review`, `active`, `rejected`, `suspended` |
| `faculty_status` | text | `none`, `pending`, `approved`, `revoked` |
| `department_id` | text | FK → departments, `ON DELETE SET NULL` |
| `academic_session_id` | text | FK → sessions, `SET NULL` |
| `bio` | text | nullable |
| `email_verified_at` | timestamptz | nullable |
| `last_login_at` | timestamptz | nullable |
| `created_at`, `updated_at` | timestamptz | defaults; updated by the API |

Indexes:

- `idx_users_role_status (role, account_status)`
- `idx_users_department (department_id)`
- `idx_users_faculty_status (faculty_status)`
- `idx_users_account_status_created (account_status, created_at)` — admin review queue and status counters (migration 004)

Privacy: `email`, `student_id`, `password_hash`, and verification state are never mapped into `PublicUser`. Student IDs are exposed only through `/auth/me` (owner) and the admin review queue.

### 3.6 Token tables

`email_verification_tokens` and `password_reset_tokens` share the same shape:

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `user_id` | text | FK → users, cascade |
| `token_hash` | text | not null, unique |
| `expires_at` | timestamptz | not null |
| `used_at` | timestamptz | nullable |
| `created_at` | timestamptz | default now() |

- Raw tokens are never stored.
- Verification tokens live 24 hours; reset tokens live 1 hour.
- Verification marks all outstanding tokens for the user as used; reset does the same.

Indexes: `idx_email_tokens_user`, `idx_reset_tokens_user`, plus `idx_email_tokens_expiry (expires_at)` and `idx_reset_tokens_expiry (expires_at)` for retention cleanup (migration 004).

### 3.7 `auth_sessions`

Revocable login sessions.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `user_id` | text | FK → users, cascade |
| `token_hash` | text | not null, unique |
| `user_agent` | text | nullable, truncated to 250 |
| `expires_at` | timestamptz | not null |
| `revoked_at` | timestamptz | nullable |
| `last_seen_at` | timestamptz | default now(); touched at most every 15 min |
| `created_at` | timestamptz | default now() |

Indexes: `idx_auth_sessions_user`, `idx_auth_sessions_expiry`, and partial `idx_auth_sessions_revoked (revoked_at) WHERE revoked_at IS NOT NULL` for cleanup (migration 004).

### 3.8 `posts`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `author_id` | text | FK → users, cascade |
| `subject_id` | text | FK → subjects, restrict |
| `academic_session_id` | text | FK → sessions, set null |
| `type` | text | `question`, `discussion`, `knowledge`, `image` |
| `title` | text | not null; API 6–140 chars |
| `body` | text | not null; API ≤12,000 chars |
| `status` | text | `published`, `hidden`, `removed` |
| `is_edited` | boolean | default false |
| `accepted_answer_id` | text | FK → answers, `ON DELETE SET NULL` |
| `created_at`, `updated_at` | timestamptz | defaults |

The accepted-answer FK is added after `answers` exists, resolving the circular dependency. The database cannot by itself verify that the accepted answer belongs to the same post; the API enforces that rule and clears the reference when an accepted answer is deleted.

Indexes:

- `idx_posts_feed_latest (status, created_at DESC)`
- `idx_posts_subject_created (subject_id, status, created_at DESC)`
- `idx_posts_author (author_id, status, created_at DESC)`
- `idx_posts_type (type, status)`
- `idx_posts_session (academic_session_id)`

### 3.9 `tags`, `post_tags`

- `tags`: `id`, unique `slug`, `label`, `created_at`.
- `post_tags`: composite PK `(post_id, tag_id)`, both FKs cascade.

Tags are global so the same topic can span departments. The API lowercases and de-duplicates labels before upserting by slug.

### 3.10 `media`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `owner_id` | text | FK → users, cascade |
| `post_id` | text | FK → posts, set null |
| `storage_key` | text | not null |
| `thumb_key` | text | not null |
| `mime_type` | text | not null (`image/webp`) |
| `width`, `height` | integer | not null |
| `size_bytes` | integer | not null |
| `alt_text` | text | not null, default empty |
| `sort_order` | integer | not null, default 0 |
| `created_at` | timestamptz | default now() |

Indexes: `idx_media_post (post_id, sort_order)`, `idx_media_owner (owner_id)`.

`post_id` is null for unattached uploads. `ON DELETE SET NULL` keeps ownership metadata if a post is hard-deleted; the application normally soft-deletes posts.

### 3.11 `post_upvotes`

| Column | Type | Constraints |
|---|---|---|
| `post_id` | text | FK → posts, cascade |
| `user_id` | text | FK → users, cascade |
| `created_at` | timestamptz | default now() |

Primary key `(post_id, user_id)` is the one-upvote invariant. Index `idx_post_upvotes_user` supports a member's voting history/cleanup. No downvote table exists.

### 3.12 `comments`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `post_id` | text | FK → posts, cascade |
| `author_id` | text | FK → users, cascade |
| `body` | text | not null; API 1–2,000 chars |
| `status` | text | `published`, `hidden`, `removed` |
| `created_at`, `updated_at` | timestamptz | defaults |

Index: `idx_comments_post (post_id, status, created_at)`. Comments are a separate entity from answers.

### 3.13 `answers`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `post_id` | text | FK → posts, cascade |
| `author_id` | text | FK → users, cascade |
| `body` | text | not null; API 10–12,000 chars |
| `status` | text | `published`, `hidden`, `removed` |
| `is_faculty_verified` | boolean | default false |
| `faculty_verified_by` | text | FK → users, set null |
| `faculty_verified_at` | timestamptz | nullable |
| `faculty_verification_note` | text | nullable, ≤500 chars |
| `is_edited` | boolean | default false |
| `created_at`, `updated_at` | timestamptz | defaults |

Indexes: `idx_answers_post (post_id, status, created_at)`, `idx_answers_author (author_id, created_at DESC)`.

The application rejects answers on non-question posts; the schema deliberately stores the post relation for every answer.

### 3.14 `answer_evaluations`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `answer_id` | text | FK → answers, cascade |
| `evaluator_id` | text | FK → users, cascade |
| `verdict` | text | `correct`, `incorrect` |
| `explanation` | text | nullable; required by API for `incorrect` |
| `created_at`, `updated_at` | timestamptz | defaults |

`UNIQUE (answer_id, evaluator_id)` enforces one active evaluation per member per answer. Re-evaluation is an upsert that updates verdict/explanation. Index `idx_answer_evaluations_answer`.

### 3.15 `faculty_approvals`

Append-only approval history.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `user_id` | text | FK → users, cascade |
| `status` | text | `pending`, `approved`, `revoked` |
| `reviewed_by` | text | FK → users, set null |
| `note` | text | nullable |
| `created_at` | timestamptz | default now() |

Index `idx_faculty_approvals_user (user_id, created_at DESC)`. The user's `faculty_status` and `role` remain the current-state authority; this table preserves history.

### 3.16 `reports`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `reporter_id` | text | FK → users, cascade |
| `target_type` | text | `post`, `comment`, `answer` |
| `target_id` | text | not null; polymorphic reference |
| `reason` | text | `spam`, `harassment`, `misleading`, `duplicate`, `inappropriate`, `privacy`, `other` |
| `details` | text | nullable, ≤800 chars |
| `status` | text | `open`, `resolved`, `dismissed` |
| `reviewed_by` | text | FK → users, set null |
| `reviewed_at` | timestamptz | nullable |
| `resolution_note` | text | nullable |
| `created_at` | timestamptz | default now() |

Indexes:

- `idx_reports_status (status, created_at DESC)`
- `idx_reports_target (target_type, target_id)`
- Partial unique `idx_reports_one_open_per_target (reporter_id, target_type, target_id) WHERE status = 'open'`.

`target_id` is intentionally not a foreign key because it points at three tables. The API validates the target on creation and guards access.

### 3.17 `moderation_actions`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `moderator_id` | text | FK → users, cascade |
| `target_type` | text | `post`, `comment`, `answer` |
| `target_id` | text | not null |
| `action` | text | `hide`, `restore`, `remove` |
| `note` | text | not null |
| `previous_status` | text | not null |
| `new_status` | text | not null |
| `created_at` | timestamptz | default now() |

Index `idx_moderation_actions_target (target_type, target_id)`. Every moderation state change requires a note.

### 3.18 `audit_logs`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `actor_id` | text | FK → users, `SET NULL` |
| `action` | text | not null, e.g. `student.verification_approve` |
| `entity_type` | text | not null |
| `entity_id` | text | nullable |
| `metadata` | jsonb | nullable |
| `created_at` | timestamptz | default now() |

Indexes: `idx_audit_created (created_at DESC)`, `idx_audit_actor (actor_id)`. Actor deletion preserves the entry with a null actor.

### 3.19 `notifications`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK |
| `user_id` | text | FK → users, cascade |
| `actor_id` | text | FK → users, set null |
| `type` | text | not null (answer, comment, upvote, evaluation, accepted, faculty_verified, moderation, verification, faculty, report_review) |
| `message` | text | not null, server-authored copy |
| `post_id` | text | FK → posts, cascade |
| `is_read` | boolean | default false |
| `created_at` | timestamptz | default now() |

Index `idx_notifications_user (user_id, is_read, created_at DESC)`. Messages are stored as rendered text so the inbox remains historically accurate even if content changes later.

### 3.20 `schema_migrations`

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK; filename |
| `applied_at` | timestamptz | default now() |

The runner records each file only after all statements in its transaction succeed.

### 3.21 `email_outbox`

Durable transactional email queue for verification and password-reset messages.

| Column | Type | Constraints |
|---|---|---|
| `id` | text | PK; also the AES-GCM additional-authenticated-data binding |
| `event_type` | text | `verify_email` or `password_reset` |
| `user_id` | text | FK → users, cascade |
| `recipient` | text | not null; masked in logs and operator output |
| `payload_ciphertext` | text | nullable; nulled at acceptance/cancellation/permanent failure |
| `payload_iv` | text | nullable |
| `payload_tag` | text | nullable |
| `status` | text | `pending`, `processing`, `accepted`, `failed`, `cancelled` |
| `attempts` | integer | default 0 |
| `max_attempts` | integer | default 6 |
| `next_attempt_at` | timestamptz | default now() |
| `locked_at` / `lock_expires_at` | timestamptz | worker lease |
| `last_error_code` / `last_error_message` | text | safe operator diagnosis |
| `last_error_class` | text | `transient` or `permanent` |
| `created_at` / `updated_at` | timestamptz | defaults now() |
| `sent_at` | timestamptz | nullable |

Indexes: due queue `(status, next_attempt_at)`, per-user history `(user_id, event_type, created_at DESC)`, processing leases `(status, lock_expires_at)`, and cleanup `(created_at)`.

The payload contains the raw token needed to compose the message, so it is encrypted with AES-256-GCM and AAD-bound to `id`. Only token hashes live in the token tables. Payloads are wiped on `accepted`, `cancelled`, and terminal `failed`; accepted, cancelled, and failed rows older than 30 days are deleted during worker cleanup by `created_at`.

---

## 4. Integrity rules enforced by the application

The database handles structural and uniqueness invariants. These business rules require context and are enforced in services/routes:

1. Only the author may edit/delete a post, answer, or comment (moderators may remove comments; admins/moderators may hide any content).
2. A member cannot upvote their own post.
3. Answers are accepted only on question posts, only by the post author, and never on their own answer.
4. An accepted answer must belong to the post; deleting, hiding, or removing it clears the reference.
5. A member cannot evaluate their own answer.
6. An `incorrect` evaluation requires an explanation.
7. Only approved faculty can faculty-verify; verification records the actor.
8. An administrator cannot review their own student ID or approve their own faculty status.
9. A report cannot target the reporter's own content.
10. Only one open report per reporter/target is possible; the partial index provides a concurrency backstop.
11. A student-ID review is valid only from `pending_student_id_review`.
12. Image attachments must be owned, unattached, and within the configured count.
13. Routes enforce university consistency for departments, sessions, and subjects.
14. Content in `hidden` or `removed` state is excluded from public feeds and detail reads unless the viewer is the owner or a moderator.

---

## 5. Deletion and retention policy

| Event | Behaviour |
|---|---|
| Post soft-deleted by author | `status = removed`; preserved for audit/ownership |
| Post hidden by moderator | `status = hidden`; public reads return 404; owner/moderator can still view |
| Comment/answer removed | `status = removed`; excluded from public detail |
| Answer deleted | Accepted-answer reference cleared if it pointed to that answer |
| User hard-deleted | Cascades posts, answers, comments, sessions, tokens, media rows, upvotes, evaluations, reports, notifications; audit actor becomes null; departments/sessions referenced by other rows use `SET NULL` |
| Token consumed | `used_at` set; rows retained for audit |
| Verification/reset token expired | Retained for 30 days after expiry, then deleted by outbox cleanup |
| Email accepted/cancelled | Token-bearing payload wiped; row retained 30 days, then deleted by outbox cleanup |
| Email permanently failed | Payload wiped immediately; safe error metadata retained for operator diagnosis (at least 30 days, then removed by cleanup) |
| Session expired or long-revoked | Deleted by worker cleanup once expiry or revocation is older than 30 days |
| Report resolved | Retained with reviewer, timestamp, and note |
| Audit entry | Retained; actor may become null |

The MVP has no self-service account-deletion endpoint. A production operator should define a verified deletion request process and back up/export obligations before enabling public launch. Hard deletion of a user currently cascades authored content; a future policy may anonymise instead to preserve community knowledge. This is recorded in the roadmap.

---

## 6. Query patterns and performance

- Feed and detail reads use aggregate subqueries in one statement rather than per-row queries.
- Feed pagination uses `COUNT(*) OVER()` for a total in the same query.
- Deep empty pages run one bounded `COUNT(*)` so `total`/`totalPages` remain accurate instead of becoming zero.
- Latest-feed queries omit the popular-score subqueries; the popular sort evaluates them only when requested.
- Popular ordering uses a SQL expression over indexed foreign keys and timestamps.
- Search uses escaped `ILIKE` across title, body, tag, subject name/code, and author display name.
- `002_targeted_indexes.sql` adds stable pagination, unread-notification, orphan-media, tag-join, and faculty-verified-answer indexes.
- `003_email_outbox.sql` adds the durable email queue, lease indexes, and due/cleanup indexes.
- `004_cleanup_and_review_indexes.sql` adds account-status/created, token-expiry, and partial revoked-session indexes for review queues and retention cleanup.
- Auth performs one indexed token-hash join per request.
- Notification unread count is an indexed count.
- Admin queues cap results at 100.
- Subject counts are computed with filtered aggregates.
- Images are lazy-loaded by the browser; database rows carry dimensions to reserve space.

### Query-plan review — 26 December 2026

`EXPLAIN (ANALYZE, BUFFERS)` was run against a seeded PGlite copy for feed latest/subject/popular, post detail and answers, admin students/stats, public stats, notification unread count, outbox stats/claim, and token/session cleanup:

- Feed latest/subject/popular and post detail/answers use the existing feed, primary-key, comments, and faculty-verified indexes; latest pages stay in the low milliseconds on the seeded data.
- Admin student filtering, unread notifications, public/admin stats, and outbox due claims use indexed access; awaited cleanup paths showed sequential scans on the small seeded tables, motivating the expiry/revoked indexes in migration 004.
- Outbox stats were consolidated to one aggregate query; no plan regressions were observed.
- PGlite disables sequential scans by default in this environment, so cost figures are not directly comparable to production PostgreSQL. This is a query-shape review, not a throughput claim.

### Recommended production checks

- Monitor slow queries and add indexes only for observed patterns.
- Re-run `EXPLAIN (ANALYZE, BUFFERS)` on feed, cleanup, and admin queries at realistic production data volume.
- Consider `pg_trgm` indexes if `ILIKE` search becomes a bottleneck.
- Keep connection pool size aligned with the PostgreSQL plan; the adapter defaults to 12.

---

## 7. Backup and migration operations

- Back up PostgreSQL and `UPLOAD_DIR` on the same schedule; a database restore without media is incomplete.
- Migrations are forward-only. Test them against a copy of production before release.
- `npm run migrate` is idempotent and safe to rerun.
- PostgreSQL migrations take a transaction-scoped advisory lock and re-check the ledger before applying.
- Production defaults `AUTO_MIGRATE` to false; run `npm run migrate` as a release step unless boot-time migration is deliberate. Current head is `004_cleanup_and_review_indexes.sql`.
- The seed script refuses production unless `ALLOW_PRODUCTION_SEED=true`; server startup ignores `AUTO_SEED` in production. Do not override either safeguard for a public launch.
- For PGlite, stop the API before copying `data/pglite`.
- Never commit `.env`, database dumps, uploaded media, or real student records.
