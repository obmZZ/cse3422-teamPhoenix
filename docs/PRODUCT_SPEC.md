# Qonnect Product Specification

**Product:** Qonnect  
**Tagline:** Connect Knowledge. Share Answers.  
**Launch audience:** United International University (UIU) students  
**Document status:** Implemented MVP  
**Last updated:** 4 December 2026

---

## 1. Vision

Qonnect is a calm, well-edited academic commons for UIU students. It gives one organised place to ask academic questions, publish explanations and diagrams, discuss subjects, and find answers that are easier to evaluate because the community can separate engagement, correctness feedback, acceptance, and faculty verification.

The product is social in behaviour but editorial in presentation. It borrows the useful parts of a community feed — authorship, discussion, voting, discovery — without copying Reddit's visual language, gamification, or noisy interaction model.

### The problem

Useful academic material is scattered across group chats, personal folders, photographed whiteboards, and earlier students' drives. Solutions are hard to find, compare, correct, or build on. A static file repository does not support follow-up questions, explanations, corrections, or trust signals.

### Product principles

1. **Knowledge first.** Features must improve discovery, solving, sharing, or learning.
2. **Social, not noisy.** Community energy comes from people and discussion, not badges or confetti.
3. **Editorial clarity.** Long academic writing should be comfortable to read.
4. **Visible trust.** Upvotes, accepted answers, correctness evaluations, and faculty verification remain distinct.
5. **Easy contribution.** Asking or sharing an image should feel quick.
6. **UIU-centred.** Academic context is department, session, and subject, not generic tags alone.
7. **Mobile-first in practice.** Reading, uploading, answering, and commenting work on a phone.
8. **Private by default.** Student IDs never appear publicly.
9. **Accessible and bilingual-ready.** Keyboard access, readable contrast, and Bangla rendering are baseline requirements.
10. **MVP discipline.** Complete the core reliably before widening scope.

---

## 2. Personas

### 2.1 Guest

A prospective student, a UIU student who has not signed in, or a visitor following a shared link.

**Goals:** understand what Qonnect is, browse public subjects and posts, read answers and comments, decide whether to register.

**Constraints:** cannot write, upvote, report, upload, or view account-only pages. The UI shows clear sign-in prompts instead of inert controls.

### 2.2 New registrant

A person with a UIU email address and a student ID.

**Goals:** create an account, confirm email ownership, understand why the student ID is under review, and browse while waiting.

**Constraints:** after registration the account is `pending_email_verification`. After email confirmation it becomes `pending_student_id_review`. Until an administrator approves it, the account cannot post, comment, answer, evaluate, upvote, report, or upload. It can read and update its own profile/settings.

### 2.3 Active student

A verified UIU student.

**Goals:** ask questions, share knowledge and images, answer, comment, upvote, evaluate answers, accept an answer to their own question, report harmful content, follow notifications.

### 2.4 Approved faculty

A member who has been nominated by an administrator and then separately approved.

**Goals:** everything an active student can do, plus mark an answer Faculty Verified with an optional note, and remove a verification they personally added.

### 2.5 Moderator

A trusted community operator.

**Goals:** view dashboard metrics, review reports, hide/restore/remove posts, comments, and answers, resolve or dismiss reports, and notify affected members. Moderators cannot review student IDs, manage faculty, create academic records, or read the administrator audit log.

### 2.6 Administrator

A UIU community operator with full trust and safety and academic-structure responsibilities.

**Goals:** everything a moderator can do, plus approve/reject student IDs, nominate/approve/revoke faculty, create departments, sessions, and subjects, and inspect all recorded audit entries.

---

## 3. Permissions matrix

| Capability | Guest | Pending | Active student | Faculty | Moderator | Admin |
|---|---:|---:|---:|---:|---:|---:|
| Browse public feed, posts, answers, comments, profiles | Yes | Yes | Yes | Yes | Yes | Yes |
| Register / verify email / reset password | Yes | Yes | Yes | Yes | Yes | Yes |
| Update own profile and password | No | Yes | Yes | Yes | Yes | Yes |
| Create/edit/delete own posts | No | No | Yes | Yes | Yes | Yes |
| Comment, answer, evaluate, upvote | No | No | Yes | Yes | Yes | Yes |
| Accept an answer on own question | No | No | Yes | Yes | Yes | Yes |
| Faculty-verify answers | No | No | No | Yes | No | No |
| Report content | No | No | Yes | Yes | Yes | Yes |
| Review reports / moderate content | No | No | No | No | Yes | Yes |
| Review student IDs | No | No | No | No | No | Yes |
| Manage faculty status | No | No | No | No | No | Yes |
| Manage departments/sessions/subjects | No | No | No | No | No | Yes |
| View audit log | No | No | No | No | No | Yes |

**Implementation rule:** every restriction above is enforced by API middleware or resource-level checks. Hiding a frontend button is never treated as authorization.

---

## 4. Content model

### 4.1 Question

A request for help with a specific academic problem. Supports a title, details, subject, optional session/tags/images, structured answers, comments, one accepted answer, correctness evaluations, and Faculty Verified answer signals.

### 4.2 Discussion

A subject-related conversation or conceptual prompt. Supports comments. Structured answers are not accepted.

### 4.3 Knowledge

A shareable explanation, study note, solved problem, or academic insight. Supports comments.

### 4.4 Image

An academic image post with a meaningful caption. Requires at least one image, accepts up to the configured cap (default five), and supports comments.

Posts may be text-only, single-image, or multi-image. Image posts must include a caption of at least 10 characters; other posts need at least 20 characters of body context. Titles are 6–140 characters; bodies are capped at 12,000 characters.

### 4.5 Engagement language

- The only general post-voting action is **Upvote**.
- There is no downvote, like, reaction collection, or public score implying academic correctness.
- Copy beside voting states: *“Upvotes show community engagement — not academic correctness.”*
- Correctness is expressed through answer evaluations, an accepted answer, and Faculty Verified status.

---

## 5. Core user journeys

### 5.1 Guest discovers and reads

1. Guest opens the landing page and sees live community counts, featured subjects, and recent public posts from the API.
2. Guest explores subjects or filters the public feed.
3. Guest opens a post and reads the body, images, answers, and comments.
4. Guest sees sign-in calls to action for writing actions.
5. Guest cannot perform a write request; the API returns `401`.

**Acceptance:** public pages render real database content; private fields are absent; no dead buttons.

### 5.2 Registration and email verification

1. Registrant selects a department and optional session, enters display name, UIU email, student ID, and password, and accepts guidelines.
2. The API validates the UIU domain, password strength, email uniqueness, normalized student-ID uniqueness, and academic context.
3. The account is created as `pending_email_verification`.
4. A hashed, 24-hour, single-use token is emailed.
5. The registrant opens the link; email is marked verified, status becomes `pending_student_id_review`, and a session is created.
6. The UI explains that an administrator must review the ID.

**Acceptance:** duplicate email/student ID returns a field error; non-UIU email returns `INVALID_EMAIL_DOMAIN`; an unverified or pending account cannot write.

### 5.3 Student-ID review

1. An administrator opens the pending queue.
2. The administrator can see the submitted student ID and department, and approves or rejects with an optional note.
3. Approval activates the account immediately; notification is created.
4. Rejection leaves the account inactive with a notification carrying the note.
5. The decision is written to the audit log.
6. An administrator cannot approve their own student verification.

**Acceptance:** review is admin-only; repeated review of a non-pending account returns `409`; the member does not need to sign in again after approval for the new permission to apply.

### 5.4 Login and session management

1. Member signs in with email and password.
2. Wrong credentials return a generic `INVALID_CREDENTIALS` error so account existence is not confirmed.
3. A revocable session record is created and an opaque token is set in an `httpOnly` cookie.
4. Logout revokes the current session.
5. Password reset/change revokes existing sessions (the current browser may remain signed in after an authenticated password change).

**Acceptance:** expired, revoked, or malformed tokens are treated as guests; protected routes return `401`; suspended/rejected members can read but not write.

### 5.5 Publish and edit a post

1. Active member chooses a post type.
2. The composer reveals relevant fields and loads subjects/sessions from the API.
3. Optional images are uploaded first, then attached by ID on publish.
4. The API re-validates all fields, academic context, image count, and ownership.
5. The post appears in feeds and detail view.
6. Only the author can edit or delete. Editing sets `isEdited`; deletion is a soft status change to `removed`.

**Acceptance:** image posts require an image; image ownership is enforced; hidden/removed posts cannot be edited by authors; deletion removes the post from public reads.

### 5.6 Upvote

1. Signed-in active member presses Upvote on another member's post.
2. First request inserts one row and notifies the author.
3. A second request removes it; the count stays correct under repeated calls.
4. The author cannot upvote their own post.

**Acceptance:** `UNIQUE(post_id, user_id)` enforces the invariant; a toggle response contains `upvoted` and `count`; no downvote endpoint exists.

### 5.7 Comment

1. Member adds a comment to a published post.
2. The author receives a notification.
3. Comment author or a moderator can remove it.
4. Removed comments disappear from public detail views.

**Acceptance:** comment body 1–2,000 characters; guests and pending accounts are rejected; moderator removal is audited.

### 5.8 Structured answer

1. Member submits an answer to a Question post.
2. Answer appears separately from comments.
3. Only the answer author can edit/delete it.
4. If an accepted answer is deleted, the post's accepted-answer reference is cleared.

**Acceptance:** answers rejected on discussion/knowledge/image posts; body 10–12,000 characters; answer deletion is ownership-checked.

### 5.9 Correctness evaluation

1. A member other than the answer author marks an answer **Correct** or **Incorrect**.
2. Incorrect requires a non-empty explanation.
3. The first evaluation inserts; later verdicts update the same row.
4. Counts and the current member's verdict are returned in the answer view.
5. The answer author is notified when the verdict changes.

**Acceptance:** own-answer evaluation returns `403`; explanation omission returns a field error; one active evaluation per evaluator/answer is enforced by a unique constraint.

### 5.10 Accept an answer

1. Only the asker sees the acceptance action.
2. Accepting sets the post's `acceptedAnswerId`; pressing again removes acceptance.
3. The asker cannot accept their own answer.
4. The answer author is notified when acceptance is added.

**Acceptance:** non-asker returns `403`; acceptance only applies to answers on question posts; public post detail reports `isAccepted` and exposes the accepted answer.

### 5.11 Faculty verification

1. Approved faculty opens an answer.
2. Faculty can mark it verified with an optional note.
3. Public UI shows a distinct **Faculty verified** marker and the verifier's identity.
4. Only the verifying faculty member or an administrator can remove the status.
5. Action is audited and the answer author is notified.

**Acceptance:** students/moderators cannot call the endpoint; faculty status requires separate admin approval; verification does not change correctness counts or upvotes.

### 5.12 Image upload

1. Member selects a JPEG, PNG, or WebP up to the configured size.
2. Browser checks type/size; the API checks the actual file signature and dimensions.
3. Sharp strips metadata, rotates correctly, resizes, and writes a WebP original and thumbnail.
4. The upload remains private until attached to a published post.
5. Publishing links the owned uploads transactionally.
6. Public post images are served through an authorized route with immutable caching; hidden media is limited to owner/moderators.

**Acceptance:** non-image content returns 400; another member's media cannot be attached; hidden post media returns 404 to guests; file names and EXIF data are not exposed.

### 5.13 Reporting and moderation

1. Member reports a post, comment, or answer with an allowed reason; `other` requires details.
2. The same member cannot have two open reports for the same target.
3. Moderator reviews the queue and resolves/dismisses with a note.
4. Moderator may hide, restore, or remove the target; open reports for that target are resolved automatically.
5. Reporter and content author receive notifications; actions are audited.

**Acceptance:** guests cannot report; own content cannot be reported; only moderators/admins can access queues; repeated resolution returns `409`; hidden content is not publicly readable.

### 5.14 Discovery

- **Latest** uses creation time with stable `id` tie-breaking.
- **Popular** uses a transparent time-decayed engagement expression: upvotes ×1, comments ×0.55, answers ×0.8, accepted bonus 2, divided by `(ageHours + 2)^1.35`. It is labelled as engagement, never quality.
- Filters: post type, subject slug, department slug, session id, author handle, text query.
- Pagination: page ≥1, limit 1–30, default 10.
- Explore groups departments and subjects; subject pages show subject context, posts, and related filters.

**Acceptance:** pagination totals are correct; searches match title/body/tags/subject; no endpoint returns the whole database.

### 5.15 Notifications

A signed-in member sees up to 50 recent notifications with unread count, can mark one or all as read, and can navigate to the related post. Notification types include answer, comment, upvote, evaluation, accepted, faculty verification, moderation, verification, faculty, and report review.

### 5.16 Profile and account settings

- Public profile: display name, handle, role, faculty badge, bio, department, session, join date, contribution stats, and published posts/answers.
- Private fields: email and student ID are available only to the owner via `/auth/me`; student ID and email are also available to admins in the review queue.
- Settings: display name, handle, bio, department, session, password change, revoke other sessions.
- Handles are lowercase, 3–24 characters, and cannot use reserved names (`admin`, `moderator`, `qonnect`, `support`).

---

## 6. Information architecture

| Route | Access | Purpose |
|---|---|---|
| `/` | Public | Editorial landing page with live overview |
| `/login`, `/register` | Public | Account entry |
| `/verify-email`, `/forgot-password`, `/reset-password` | Public | Token flows |
| `/feed` | Public shell | Latest/Popular feed with filters |
| `/explore` | Public shell | Departments, subjects, discovery |
| `/subjects`, `/subjects/:slug` | Public shell | Subject shelf and hub |
| `/posts/:id` | Public shell | Post detail, answers, comments |
| `/u/:handle` | Public shell | Public profile and contributions |
| `/new`, `/posts/:id/edit` | Active participant | Composer |
| `/notifications` | Authenticated | Inbox |
| `/settings` | Authenticated | Profile, password, sessions |
| `/onboarding` | Authenticated | Account-state guidance |
| `/admin` | Moderator/Admin | Moderation and administration desk |
| `*` | Public | Editorial not-found page |

Desktop uses a persistent left reading-room rail. Mobile uses a top compact bar and a bottom navigation with Home, Explore, Write, Subjects, and Alerts.

---

## 7. Explicit non-goals for this MVP

- Video, reels, livestreaming, or audio posts.
- Direct messages, group chat, or calls.
- Payments, ads, subscriptions, or monetisation.
- Downvotes, likes, emoji reactions, or follower-count gamification.
- Follows, personalised “For You” ranking, bookmarks, or saved collections.
- AI answer generation or mandatory AI image extraction.
- Native mobile apps.
- Multi-university registration, switching, or cross-university discovery.
- Student ID-card scans or sensitive document uploads.
- Automatic institutional roster validation.

---

## 8. Product acceptance criteria

The MVP is accepted when:

1. A guest can browse real public subjects, posts, answers, and comments.
2. A UIU registrant can verify email, see pending-ID status, and later be approved by an admin.
3. Pending and guest writes are rejected server-side.
4. An active student can create all four post types, with one or multiple validated images.
5. Upvotes toggle, cannot be self-applied, and cannot duplicate.
6. Comments and structured answers are separate and ownership-safe.
7. Incorrect evaluations require an explanation and reevaluation updates the same record.
8. Only an approved faculty member can verify an answer; only the asker can accept one.
9. Reports can be filed, reviewed, resolved, and audited.
10. Public responses never expose email or student ID.
11. Desktop and mobile layouts have no horizontal overflow; primary actions are keyboard reachable.
12. Lint, typecheck, integration tests, and production build pass.
13. A fresh developer can follow the README and run the app.
