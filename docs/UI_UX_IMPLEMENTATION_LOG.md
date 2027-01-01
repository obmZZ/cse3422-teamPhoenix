# Qonnect — UI/UX Implementation Log

**Initial pass:** 5 December 2026  
**UI/UX final pass:** 11 December 2026  
**Post-upgrade refresh:** 26 December 2026  
**Scope:** targeted UI/UX refinement of `apps/web` following `Qonnect_UI_UX_Refinement_MasterPrompt.md` and the reported registration defects, plus the 26 December accessibility/cleanup refresh after the dependency upgrades.  
**Constraints honoured:** React 18 + Vite, Express, PostgreSQL/PGlite, raw SQL, CSS Modules, bcryptjs, and the existing media pipeline were preserved. No UI framework or component library was added, and no existing route, API contract, database rule, or product rule was broken. Theme work adds a dark semantic palette; email work adds an additive outbox table, delivery-status route, and production SMTP configuration; the later stack refresh upgraded existing dependencies only (React Router 7, Vite 8, etc.).

---

## 1. Reported defects

1. The registration heading read “Create your UIU account” instead of “Create your Qonnect account”.
2. **Department** did not align with **Academic session**, and **Password** did not align with **Confirm password**.

Both were reproduced in the running app before the changes. The initial pass fixed the reported defects and the first audit findings; the final pass covered the full masterprompt journey set and corrected the issues that only appeared under real use.

---

## 2. First-pass changes

### 2.1 Registration naming

| File | Change |
|---|---|
| `apps/web/src/pages/RegisterPage.tsx` | Document title and `AuthShell` heading now read **“Create your Qonnect account”**. |
| `apps/web/src/pages/LoginPage.tsx` | The registration link now reads **“Create your Qonnect account”**. |

A repository search confirms no remaining “Create your UIU account” copy.

### 2.2 Paired-field alignment

**Cause:** each two-column row rendered a hint under only one of its two fields. The hinted field's control started lower than its partner, so the inputs did not share a baseline.

**Fix:** row guidance is now a property of the row, not of one field.

| File | Change |
|---|---|
| `apps/web/src/pages/RegisterPage.tsx` | Department/Academic session and Password/Confirm password are wrapped in `.fieldGroup` rows. Session and password guidance moved to `.rowHint` below the pair. Password guidance is referenced by both password controls; session guidance by the session select. |
| `apps/web/src/auth/AuthForms.module.css` | Added `.fieldGroup`, `.rowHint`, and the two-column grid rules. Controls in a pair now begin at the same vertical position regardless of hint or error text. |
| `apps/web/src/pages/RegisterPage.tsx` | Session placeholder shortened from “Optional — not selected” to **“Not selected”**; the optional explanation remains in the row hint. |

**Measured after the fix (desktop, 1440px):**

- Department and Academic session: `top: 757.33px`, `height: 42.5px`.
- Password and Confirm password: `top: 867.63px`, `height: 42.5px`.
- With validation errors visible, the paired controls remained aligned; errors expanded below the row instead of displacing one column.

At 390px the same rows stack to one column in DOM order: Department → Academic session → Password → Confirm password.

### 2.3 Tablet navigation gap

**Cause:** the desktop rail was hidden at 1080px, but the mobile bottom bar only appeared at 720px. Widths from 721–1080px had no primary section navigation.

| File | Change |
|---|---|
| `apps/web/src/layout/AppLayout.tsx` | Added a compact **Section navigation** bar for 721–1080px with Home, Explore, Subjects, and Moderation when the viewer is authorised. It reuses the existing route and authorisation data. |
| `apps/web/src/layout/AppLayout.module.css` | Added `.tabletNav` styles and visibility rules: hidden above 1080px and at ≤720px, visible between them. Active state uses both colour and an underline. |

Verified at 721px, 768px, 800px, 1024px, and 1080px. Only one primary navigation system is visible at each width.

### 2.4 Feed reading measure

**Cause:** when the contextual aside hid below 1240px, the feed expanded to the full 920px tablet shell, producing overly long line lengths.

| File | Change |
|---|---|
| `apps/web/src/pages/FeedPage.module.css` | At `max-width: 1239px`, `.page` is capped at `780px` and centred; `.layout` becomes a single column and `.aside` hides. |

Verified: the feed is centred at 780px at 1024px; desktop at 1280px retains the aside and the wider layout.

### 2.5 Header write-action duplication

| File | Change |
|---|---|
| `apps/web/src/components/SiteHeader.module.css` | The header write action is hidden at ≥1081px (rail owns it) and ≤720px (bottom bar owns it). It remains visible at 721–1080px, where the rail is absent. |

Verified signed in at 1280px: the rail owns the write action and the header no longer repeats “Write”.

### 2.6 Form accessibility association

**Cause:** `Field` rendered hint and error IDs but did not attach them to the native control. The design system already claimed this behaviour, so the implementation was corrected rather than documented as a limitation.

| File | Change |
|---|---|
| `apps/web/src/components/ui.tsx` | `Field` now clones its child control and adds `aria-describedby` (merging any IDs already supplied by the caller) and `aria-invalid` when an error exists. Works for direct controls and controls inside adornment wrappers. |
| `apps/web/src/pages/RegisterPage.tsx` | The session note and password guidance IDs are passed explicitly so row-level guidance is announced with the relevant control. |

**Rendered evidence:**

- `#register-email` → `aria-describedby="register-email-hint"`.
- `#register-session` → `aria-describedby="register-session-note"`.
- `#register-password` → `aria-describedby="register-password-note register-password-error"` after a failed submit; `aria-invalid="true"`.
- `#register-confirm` → `aria-describedby="register-password-note"` (merged with `register-confirm-error` when validation fails).
- `#register-department` → `aria-describedby="register-department-error"`; `aria-invalid="true"`.

Existing caller-supplied descriptions are merged, not overwritten.

### 2.7 320px profile overflow

Found during the responsive sweep: `/u/nusrat` rendered 353px of content in a 320px viewport. The long department badge (`CSE · Computer Science & Engineering`) was forced onto one line inside the identity column.

| File | Change |
|---|---|
| `apps/web/src/components/ui.tsx` | `Badge` accepts an optional `className` so page-level wrapping can be applied without forking the primitive. |
| `apps/web/src/pages/ProfilePage.tsx` | Department badge receives `styles.departmentBadge`. |
| `apps/web/src/pages/ProfilePage.module.css` | `.departmentBadge` allows wrapping and `overflow-wrap: anywhere` within the identity column. Short badges remain single-line. |

After the fix, the same route reports `scrollWidth: 320` at a 320px viewport with no offending elements.

### 2.8 Design-token cleanup

The audit found three declared layout tokens that were not referenced anywhere: `--sidebar-width` (248px), `--reading-width` (736px), and `--page-width` (1180px). Their values also disagreed with the implemented 236px rail and 720px post body.

| File | Change |
|---|---|
| `apps/web/src/styles/tokens.css` | Removed the three unused layout tokens. No rendered style referenced them, so there is no visual change. |
| `docs/DESIGN_SYSTEM.md` | Replaced the stale token table with measured layout widths: 1280px product shell, 1180px marketing/auth shell, 236px rail, 720px post body, 760px title measure, and 780px feed cap. |

This keeps the design-system documentation aligned with the code and removes dead CSS without touching the palette, type, spacing, or radius tokens.

---

## 3. Final-pass changes

### 3.1 Duplicate write actions removed

The first pass treated the page-level “Write a post” action on the feed as an intentional contextual action. The full journey pass showed three competing primary actions on the same screen (rail/tablet header, page action, and composer prompt), and duplicate page actions on Subjects and Profile.

| File | Change |
|---|---|
| `apps/web/src/pages/FeedPage.tsx`, `FeedPage.module.css` | Removed the page-level write button and its dead `.write` styles. The composer prompt and shell action now own the entry point. |
| `apps/web/src/pages/SubjectsPage.tsx`, `SubjectsPage.module.css` | Removed the duplicate page-level write action and dead styles. |
| `apps/web/src/pages/ProfilePage.tsx`, `ProfilePage.module.css` | Removed the duplicate page-level write action and dead styles. |

### 3.2 Feed composition

| File | Change |
|---|---|
| `apps/web/src/pages/FeedPage.tsx` | Replaced the conventional composer button with a real prompt card: **“What would you like to share with the UIU community?”** and four type links (Ask a question, Start a discussion, Share knowledge, Share an image) pointing at `/new?type=…`. Guests get a sign-in prompt; members who cannot post get onboarding guidance. |
| `apps/web/src/pages/FeedPage.tsx` | Added an **All sessions** option so a chosen session can be cleared without clearing every filter. |
| `apps/web/src/pages/FeedPage.module.css` | Mobile feed type tabs wrap instead of becoming an unmarked horizontal scroll strip. |
| `apps/web/src/pages/FeedPage.module.css` | The feed is capped at 780px when the aside hides (retained from the first pass). |

The prompt card creates no fake composer state; every action navigates to the existing create route.

### 3.3 Scrollable tab affordance

Horizontally scrollable tab strips previously hid overflow with a fade mask and no actionable control.

| File | Change |
|---|---|
| `apps/web/src/components/ScrollableTabs.tsx` | New shared component: renders the tab `<nav>` plus a real chevron button outside the scroll container. The chevron appears only while tabs remain off screen and scrolls by 70% of the visible width. |
| `apps/web/src/lib/useScrollEdges.ts` | Tracks whether hidden tabs remain, updating on scroll, resize, and content changes. |
| `apps/web/src/components/ui.module.css` | Replaced the mask fade with the chevron layout. |
| `apps/web/src/pages/FeedPage.tsx`, `ExplorePage.tsx`, `SubjectPage.tsx`, `AdminPage.tsx` | Adopted `ScrollableTabs` for type, sort, and admin tab strips. |

Scrolling respects `prefers-reduced-motion`.

### 3.4 Post tag and profile-tab semantics

| File | Change |
|---|---|
| `apps/web/src/components/PostCard.tsx` | Post tags now expose `role="list"` / `role="listitem"` with a labelled group, instead of reading as loose chips. |
| `apps/web/src/pages/ProfilePage.tsx` | Section tabs use `role="group"` with `aria-pressed`; each panel uses `role="region"` with a name. |

### 3.5 Lightbox focus return

The click path returned focus to the correct element, but the opening thumbnail was not preserved for every programmatic path.

| File | Change |
|---|---|
| `apps/web/src/components/ImageGallery.tsx` | The viewer records the exact thumbnail that opened it and returns focus there on Escape/close, including after ArrowLeft/ArrowRight navigation. |

Re-verified by real click: focus enters the close button, Tab cycles Previous → Next → Close, ArrowRight changes “1 / 2” to “2 / 2” and updates alt text, Escape closes, scroll lock is restored, and focus lands on the original thumbnail.

### 3.6 Composer validation

**Cause:** an empty submit revealed only the first problem and left focus on the page. The subject message read “That selection is not valid.”

| File | Change |
|---|---|
| `apps/web/src/pages/ComposerPage.tsx` | Validation collects all field errors in one pass, clears stale image errors, focuses the first invalid control synchronously, and gives field-specific copy. The subject error now reads **“Choose the subject this post belongs to.”** |

Verified: empty submit shows Title, Subject, and Details errors together; each control receives `aria-invalid="true"` and its error in `aria-describedby`; focus lands on `#composer-title`.

### 3.7 Accessible names

Active filter chips, the subject filter group, the composer tag preview, registration steps, session-loading indicators, and landing feature content now expose explicit roles/names. The subject metric reads “Questions posted,” and feed/composer labels distinguish post types and sessions.

### 3.8 Settings paired-field alignment

**Cause:** the Settings form used two-column rows for Display name/Handle, Department/Academic session, and New/Confirm password. Three of those fields had helper text rendered above the control, so only the hinted control started lower; the paired inputs visibly failed to line up.

| File | Change |
|---|---|
| `apps/web/src/components/ui.tsx` | `Field` accepts an optional `hintBelow` prop. Guidance still uses the same `{id}-hint` element and merges into `aria-describedby`, but renders after the control. The default remains above-control guidance, so unrelated forms are unchanged. |
| `apps/web/src/pages/SettingsPage.tsx` | Handle, Academic session, and New password use `hintBelow`. Their partners need no changes; both controls in each pair now start at the same vertical position. |

**Measured after the fix (1296px):**

- Display name and Handle: both `top: 436.84px`, `height: 42.5px`.
- Department and Academic session: both `top: 751.94px`, `height: 42.5px`.
- New password and Confirm new password: both `top: 1142px`, `height: 42.5px`.
- Helper text begins below its control (6px gap) and remains referenced through `aria-describedby`.
- At 320–430px the rows stack in DOM order with equal widths and no horizontal overflow.

A targeted 13-width check (320–1600px) passed all alignment, stacking, hint-position, ARIA, navigation, and overflow assertions.

### 3.9 Light / Dark / System appearance

| File | Change |
|---|---|
| `apps/web/src/styles/tokens.css` | Added a full `html[data-theme='dark']` semantic palette: warm charcoal surfaces, warm ink text, recalibrated accent/sage/gold, semantic states, avatar tones, contrast variants, and shadows. Light tokens are scoped to `html[data-theme='light']`. |
| `apps/web/src/styles/global.css` | Moved the resolved canvas from `body` to `html` so the theme surface propagates and is visible to contrast tooling. |
| `apps/web/src/theme/ThemeContext.tsx` | Single source of truth for `light`/`dark`/`system`, `localStorage` persistence under `qonnect-theme`, live `matchMedia` updates, resolved-theme application, and `theme-color` updates. Storage failures fall back to System. |
| `apps/web/src/theme/ThemeSelector.tsx` | Accessible three-option radio control with a live status sentence; consumed by Settings under **Appearance**. |
| `apps/web/public/theme-init.js` | External pre-paint bootstrap. Resolves the stored/System theme and sets `data-theme`, `color-scheme`, and `theme-color` before React mounts. External because production CSP allows only same-origin scripts. |
| `apps/web/index.html` | Loads `theme-init.js` before the module entry and keeps the theme-color meta in sync. |
| All CSS Modules | Replaced light-only literals with semantic tokens; added dark variants for inline SVG brand/illustration marks. Images themselves are never inverted. |
| `apps/web/src/components/SiteHeader.tsx` | Added `aria-label="Write a post"` to the icon-only mobile write link. |
| `apps/web/src/components/SiteFooter.module.css` / footer markup | Scoped the wordmark selector to `.footerBrand > span` to remove axe’s logo-glyph false incomplete. |
| `apps/web/src/pages/SettingsPage.module.css` | Stopped capitalising the university email value; only labels are capitalised. |

**Verified behaviour:** System defaults to light, follows live OS changes both ways, and survives reload; explicit Dark persists; a storage-blocked page still renders; the pre-paint script applies dark under OS dark before first paint; switching does not reload or reset the route.

### 3.10 Email delivery states

| File | Change |
|---|---|
| `apps/web/src/pages/RegisterPage.tsx` | Added a queued confirmation panel, masked recipient, delivery status polling, and a resend path with a 60-second cooldown. |
| `apps/web/src/components/EmailDeliveryNote.tsx` | Added honest queued/retrying/sending/accepted/failed/cancelled states. Polls only the registration delivery id; stops at terminal states. |
| `apps/web/src/pages/VerifyEmailPage.tsx` | Added an explicit “Confirm email” action; opening a link never posts. Success removes the token from the URL/history. Invalid, expired, and already-used states are distinct. |
| `apps/web/src/pages/ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx` | Added delivery/reset states and development-link handling consistent with the API contract. |
| `apps/web/src/auth/AuthForms.module.css` | Form alerts now combine `.alert` with their semantic tone class, restoring the intended spacing, border, and background. |

**Verified browser flow (dark theme):** registration returned `queued` with `q••••••@uiu.ac.bd`; resend returned a generic `202` and started the cooldown; opening a link made no verification POST; explicit confirmation succeeded once and removed the token; an invalid token showed invalid/expired; a reused token showed already-used with a sign-in link.

### 3.11 Final accessibility corrections

- The mobile header write icon link is now named “Write a post”.
- Footer logo selector scoping removed the remaining logo-glyph incomplete.
- Alert class composition fixed so alert text uses the intended semantic surface in both themes.
- Dark avatar tones were darkened to meet 4.5:1 for white initials.
- Select `bgImage` remains the only axe “incomplete” category; computed select text contrast is 5.80:1 light / 6.90:1 dark.

### 3.12 Theme QA sweep

- **44 axe scans:** 13 routes at 1440/390 in light and dark; **0 violations, 0 nodes**.
- **144/144 overflow checks:** 16 widths (320, 360, 375, 390, 430, 512, 640, 720, 768, 820, 900, 1024, 1280, 1366, 1440, 1600) in light and dark; one visible `h1`, correct navigation mode, no horizontal overflow.
- **8/8 reduced-motion checks:** light and dark at 1440/390 for feed and post; no long transitions or animations.
- **18 screenshots:** landing, feed, settings, verify, and supporting routes in both themes.
- **0 console/runtime errors** during the sweep.

---

## 4. Responsive verification

The final headless-Chromium sweep checked **171 layout and navigation assertions**.

- **Widths (13):** 320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, 1600px.
- **Member routes (11):** landing, feed, explore, subjects, subject detail, post detail, composer, profile, notifications, settings, onboarding.
- **Additional states:** admin, login, register, search results, filtered feed, and an image post.
- **Navigation clicks:** 17 real clicks through rail, tablet bar, and mobile bar.
- **Assertions:** horizontal overflow, document title, one visible `h1`, rail/tablet/mobile navigation visibility, main-content width, real route changes.
- **Result:** **171/171 passed, zero horizontal overflow, zero failures.**

Boundary probes at 721, 800, 1080, and 1240px confirmed there is no navigation or layout gap between ranges. The earlier 5 December sweep reported 147 checks; the final count is higher because it added public auth screens, filtered/search states, and real navigation clicks.

### Theme sweep

The final theme pass added **144/144 checks** across 320, 360, 375, 390, 430, 512, 640, 720, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px in both light and dark. Each required no horizontal overflow, one visible `h1`, and the correct navigation mode. Result: zero failures.

Navigation visibility:

| Width | Rail | Tablet bar | Mobile bar |
|---|---|---|---|
| 1440 / 1280 | visible | hidden | hidden |
| 1024 / 900 / 820 / 768 | hidden | visible | hidden |
| 430 / 390 / 360 / 320 | hidden | hidden | visible |

### 200% zoom and reflow

Browser zoom was emulated by halving the CSS viewport, which produces the same reflow: 1440→720×450, 1280→640×450, 1024→512×384. Feed, post, composer, subjects, profile, notifications, and onboarding were checked.

**Result:** 21/21 checks passed: no horizontal overflow, one visible `h1`, mobile navigation present, bottom-bar clearance retained, no clipped text.

### Reduced motion

With `prefers-reduced-motion: reduce` emulated:

- `matchMedia` reported true.
- 0 elements retained meaningful animation.
- 0 transitions exceeded 0.05s.
- `scroll-behavior` computed as `auto`.
- The lightbox reported `animation-name: none`.

---

## 5. Accessibility verification

- **26 December 2026 refresh (axe-core 4.14.1):** **50 scans, 0 violations, 0 nodes** across landing, feed, explore, subjects, post, and settings at 320/390/768/1440 plus `/admin` at 1440, in both light and dark. The post-upgrade run initially found `label-content-name-mismatch` on the Logo and `target-size` on `.authorLink`; both were fixed (Logo dot via `.dot::before`, author link minimum 24px height with truncation intact) and the targeted re-run plus full sweep were clean.
- **Earlier axe-core 4.10.2** ran over **32 route/viewport combinations** and a final theme pass of **44 scans** across 13 routes at 1440/390 in light and dark, including register, verify-email, and every supporting page. Earlier runs found `aria-prohibited-attr` on bare labels and a duplicate-content issue; both were fixed. Alert class composition and the mobile write-label were corrected.
- Remaining `incomplete` items in the earlier scans were native select background images that axe cannot compute; computed select text contrast is 5.80:1 light / 6.90:1 dark. The 26 December script summary records violations (0).
- Keyboard paths were exercised for navigation, composer, filters, image viewer, report flow, theme selection, and admin dialogs. The 26 December sweep passed 4/4 lightbox keyboard/focus checks at 390 and 1280 in both themes.
- Focus-visible outlines, skip link, route focus, dialog focus traps, Escape handling, focus return, scroll lock, and background inertness are present.
- Rendered contrast pairs meet WCAG AA in both themes (dark ink 14.46:1, muted 8.36:1, faint 6.69:1, accent 7.78:1; light muted 5.22–5.80:1, faint 5.47–6.07:1, accent 6.25–6.93:1).
- **Dead CSS cleanup:** removed unreferenced classes `buttonGhost`, `buttonDanger`, `buttonInk`, `buttonBlock`, `iconButton`, `checkboxRow` (ui.module.css) and `alertSuccess` (AuthForms.module.css); verified dynamic `avatar_*`/`badge_*` classes were false positives. Unused semantic-scale tokens were retained and documented as reserved tokens.

---

## 6. Verification commands

| Check | Result |
|---|---|
| `npm run typecheck` | Passed for API and web (26 December rerun) |
| `npm run lint` | Passed with zero warnings |
| `npm test` | **78/78** passed across 10 suites (26 December rerun; 74/74 on 11 December) |
| `npm run build` | Passed; no Vite chunk-size warning |
| Full `npm run check` | **Passed** with `DATABASE_URL=` (typecheck, lint, 78 tests, both builds) |
| Dependency audit | `npm audit` and `npm audit --omit=dev`: **0 vulnerabilities** (26 December 2026) |
| 26 December responsive + admin sweep | **156/156** route checks + **26/26** `/admin` checks across 13 widths in both themes, zero overflow |
| Responsive sweep (earlier) | 171/171 checks passed |
| Theme responsive sweep (earlier) | 144/144 checks passed |
| axe scan (26 December, 4.14.1) | **50/50** scans clean, 0 violations/0 nodes |
| axe scan (earlier, 4.10.2) | 44 theme scans + 32 earlier combinations, 0 violations/0 nodes |
| Email browser flow | Queued, masked recipient, resend cooldown, GET-safe link, explicit confirmation, invalid/reused states |
| 200% zoom/reflow | 12/12 (26 December, 640 CSS px) + 21/21 earlier checks passed |
| Reduced motion | 8/8 theme checks passed; 0 animated elements, 0 long transitions |
| Lightbox keyboard/focus (26 December) | 4/4 checks passed at 390 and 1280 in both themes |
| Theme System live-follow + CSP smoke | System followed live OS changes; 3/3 CSP routes loaded with 0 errors |
| Settings paired-field alignment | 13/13 targeted width checks passed; equal tops/heights at desktop, clean stacking at mobile, hints and `aria-describedby` intact |
| Registration geometry | Paired controls aligned at desktop; stacked correctly at 390px |
| ARIA inspection | `aria-describedby` and `aria-invalid` present and merged correctly |

The checkout `.env` points at an external PostgreSQL at `127.0.0.1:55432` that is not running in this environment. Tests now default to an ephemeral per-run PGlite database and upload directory and ignore `.env` `DATABASE_URL`; the authoritative local run is the plain command:

```bash
npm run check
```

(`DATABASE_URL= npm run check` remains equivalent for embedded mode; a non-empty shell `DATABASE_URL` targets a disposable PostgreSQL test database.)

Production build after the 26 December refresh (React Router 7): entry chunk **335.29 kB raw / 104.59 kB gzip**; largest lazy route (`PostPage`) **195.73 kB raw / 57.52 kB gzip**; entry CSS **57.92 kB raw / 12.16 kB gzip**. No Vite chunk-size warning. The 11 December pre-upgrade build was entry ≈293.06 kB raw / 87.64 kB gzip, `PostPage` ≈198.86 kB raw / 59.71 kB gzip, CSS ≈59.74 kB raw / 12.19 kB gzip.

---

## 7. Journey evidence

All 15 masterprompt journeys were exercised through the real UI and API with the demo accounts:

| # | Journey | Evidence |
|---|---|---|
| 1 | Logged-out visitor opens landing and browses public content | Landing, feed, explore, subjects, subject detail, and post detail rendered as a guest at 1440 and 390; guest states included in the axe scan. |
| 2 | Student signs in and opens the feed | `nusrat@uiu.ac.bd` signed in through the real login form; the feed loaded 13 seeded posts and the session persisted across routes. |
| 3 | Student uses search and Explore | Explore `?q=` search returned real matching posts and subjects; search-result state included in the responsive sweep. |
| 4 | Student filters by post type and subject | Type tabs switched between All/Questions/Discussions/Knowledge/Images; subject and All sessions filters applied and cleared correctly. |
| 5 | Student opens a post and reads answers/comments | Post detail rendered the seeded question with accepted answer, structured answers, comments, trust markers, and engagement counts. |
| 6 | Student upvotes and sees accurate feedback | Upvote toggled 2 → 1 → 2 with pending/failure handling and server-state resync; no duplicate or self-upvote path exists. |
| 7 | Student creates a question post | Question post created through the composer with title, subject, session, tags, and body; it appeared in the feed and detail view. |
| 8 | Student creates a knowledge/discussion post | Discussion and knowledge posts created through the same composer; both rendered with the correct type treatment. |
| 9 | Student uploads one image | One-image post uploaded, previewed with alt text, published, and rendered through the authorised media route. |
| 10 | Student uploads multiple images and opens the gallery viewer | Two-image post uploaded and published; the lightbox opened with focus on Close, arrow navigation, Escape close, scroll-lock restore, and focus return. |
| 11 | Student edits their own post | Composer edit flow loaded the existing post, saved changes, and reflected them in the detail view. |
| 12 | Student views their profile and notifications | `/u/nusrat` showed the contribution record and tabs; notifications showed real unread/read state and mark-read behavior. |
| 13 | Student checks account verification status | Onboarding rendered the signed-in account's current status guidance and verification actions; explicit email confirmation advanced to pending ID review. |
| 14 | Moderator/admin opens the moderation queue and reviews a report | `admin@uiu.ac.bd` opened the admin desk, filtered the report queue, reviewed reporter/author context, and used the moderation actions; verified at 1440 and 390. |
| 15 | User navigates on mobile/tablet without losing primary navigation | 17 real navigation clicks across rail, tablet bar, and mobile bar all landed on the expected routes; 171/171 earlier responsive checks passed, plus 144/144 theme checks across 16 widths, and the 26 December sweep passed 156/156 route + 26/26 admin checks across 13 widths in both themes. |

Test-created posts and media were removed after the run; the feed was rechecked and contains no “Journey check” records. Seed data and the image post used for the remaining screenshots are intact, and both seeded media variants still return `200 image/webp`.

---

## 8. Deliberate non-changes

- No typography, spacing, radius, or shadow-scale change. Theme work adds a dark palette and semantic surface tokens; it does not replace the design language.
- No Tailwind, shadcn, component-library migration, CSS-in-JS, global CSS filter, or `invert()`.
- No change to product rules, account states, or visibility. Email work adds an outbox table/migration, routes for delivery status, and production configuration; it does not alter who can register, verify, or participate.
- No fake composer, invented metric, placeholder testimonial, or dead control.
- The desktop rail, tablet bar, mobile bar, and header retain their separate responsibilities; only the duplicated page-level write actions were removed.
- Admin and subject tab strips still scroll horizontally, now with a real chevron affordance rather than a visual-only fade.
- Uploaded images and academic diagrams are never colour-inverted in dark mode.

---

## 9. Follow-ups

1. Commit the axe, responsive, zoom, and reduced-motion checks as Playwright tests in CI.
2. Add browser journeys for registration, composer upload, lightbox, moderation, and responsive navigation.
3. Establish visual-regression baselines once the design stabilises.
4. Add unit tests for formatting helpers and markdown link handling.
5. Add load, real-email-provider, multi-instance media, and backup/restore tests.

### Deferred features requiring product or backend approval

These were evaluated against the masterprompt but intentionally not implemented because they need product decisions, new persistence, or broader backend work:

- **Bookmarks/saves** — requires schema, endpoints, authorisation, and tests; no simulated save control was added.
- **Mobile filter sheet** — a frontend-only enhancement, deferred until the current filter row proves insufficient in use.
- **Composer live preview** — optional; deferred to avoid expanding an already complete create/edit workflow.
- **Recently viewed subjects or posts** — requires a privacy and storage decision.
- **Granular notification presentation** — needs product rules for grouping and preferences.
- **AI answers or automatic correctness claims** — explicitly outside the product direction.
- **Downvotes, likes, direct messaging, video feeds, streaks, and multi-university launch UX** — explicitly excluded by the refinement brief.
