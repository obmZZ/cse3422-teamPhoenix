# Qonnect — UI/UX Audit

**Initial audit:** 5 December 2026  
**Latest validation:** 26 December 2026 (theme/email validation 11 December 2026)  
**Workspace:** `/home/saimon/Desktop/Project/Qonnect`  
**Scope:** the React web application in `apps/web`, its CSS Modules, shared components, design tokens, application shell, and responsive and accessible behaviour.  
**Method:** source inspection, computed-layout checks in headless Chromium, real signed-in browser journeys, axe-core 4.14.1, keyboard/focus inspection, contrast calculations, 200%-zoom reflow checks, and screenshots at representative widths. The API, database, authentication model, and product rules were treated as fixed constraints.

---

## 1. Summary

Qonnect already had a coherent premium-editorial foundation: warm paper surfaces, Newsreader display type, Inter interface type, one blue accent, restrained semantic colour, quiet borders, and a consistent reading-room shell. The audit did **not** find a reason to rebuild the visual language, introduce Tailwind/shadcn, or replace the CSS Modules architecture. No UI dependency or CSS framework was added; the later stack refresh upgraded existing libraries only. The theme phase adds a dark semantic palette; email delivery adds an additive outbox and routes, documented in `EMAIL_DELIVERY_AUDIT.md`.

**Final result**

- **0 P0 defects** — no route, permission, or data path was blocked.
- **9 P1/P2 issues corrected** from the initial audit, plus **8 additional issues found and corrected** during the deeper passes and **2 axe findings plus dead CSS** cleaned up in the 26 December 2026 refresh.
- **171/171 earlier responsive checks passed** across 13 widths, and the final **26 December sweep passed 156/156 route checks plus 26/26 `/admin` checks** across 320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px in both themes; **zero horizontal overflow**.
- **0 axe-core violations** across the 26 December 2026 50-scan sweep (landing, feed, explore, subjects, post, settings at 320/390/768/1440 plus `/admin` at 1440 in both themes), and across the earlier 32 combinations and 44 theme scans.
- **12/12 zoom checks** passed at effective 200% (640×450 CSS px) in the 26 December sweep (plus 21/21 earlier at 720/640/512); **8/8 reduced-motion checks** passed in both themes; **4/4 lightbox keyboard/focus checks** passed.
- **A complete Light / Dark / System appearance system** with persisted mode, live OS-following System, pre-paint bootstrap, and an accessible Settings control.
- **A durable, encrypted, retried email-delivery pipeline** for verification and password reset, with real SMTP TLS enforcement and honest UI states.
- **All 15 core user journeys** were exercised through the real UI and API.
- **78/78 API tests across 10 suites, typecheck, lint, both production builds, and both npm audits (0 vulnerabilities) passed** with the embedded PGlite configuration.

The remaining work is committed test automation, owner-controlled real-provider email acceptance, and product-approved enhancements, not repair of the core experience.

---

## 2. Page and route inventory

| Route | Access | Shell | Purpose |
|---|---|---|---|
| `/` | Public | Marketing header | Editorial landing page built from live community data |
| `/login` | Public | Auth shell | Sign in |
| `/register` | Public | Auth shell | Three-step account onboarding |
| `/verify-email` | Public | Auth shell | Email confirmation and resend |
| `/forgot-password` | Public | Auth shell | Request a reset link |
| `/reset-password` | Public | Auth shell | Consume a reset token |
| `/feed` | Public read | App shell | Latest/Popular feed, type/subject/session filters, pagination |
| `/explore` | Public read | App shell | Search and discovery |
| `/subjects` | Public read | App shell | Department/subject directory |
| `/subjects/:slug` | Public read | App shell | Subject context and subject feed |
| `/posts/:id` | Public read | App shell | Post, images, answers, evaluations, comments |
| `/u/:handle` | Public read | App shell | Public contribution profile |
| `/notifications` | Signed in | App shell | Notification inbox |
| `/settings` | Signed in | App shell | Profile, appearance, account, privacy, and security settings |
| `/onboarding` | Signed in | App shell | Verification and account-status guidance |
| `/new` | Active participant | App shell | Composer create flow |
| `/posts/:id/edit` | Post author | App shell | Composer edit flow |
| `/admin` | Moderator/admin | App shell | Moderation, review queues, academic structure, audit |
| `*` | Public | App shell | Not-found state |

The public read routes deliberately share the signed-in application shell. Guests see the same navigation and reading layout, with sign-in/join actions in place of account controls.

---

## 3. Shared component inventory

- **Brand/navigation:** `Logo`, `SiteHeader`, `AppLayout`, tablet section navigation, mobile bottom navigation, skip link.
- **Identity:** `Avatar`, `RoleBadge`, `Badge`, `AuthorLine`.
- **Actions:** primary/secondary/ghost/danger buttons, `IconButton`, `UpvoteButton`, pagination.
- **Forms:** `Field`, input, textarea, select, checkbox/radio cards, inline errors, password visibility control, composer validation summary.
- **Content:** `PostCard`, `PostTypeTag`, `PostTrustMarkers`, `ImageGallery`, `Markdown`, `AnswerCard`, comment list.
- **Structure:** `PageHeader`, `SectionLabel`, cards, rules, tabs, `ScrollableTabs`, filter controls.
- **Feedback/overlays:** `Modal`, `ConfirmDialog`, `ReportDialog`, `ToastProvider`, skeletons, `EmptyState`, `ErrorState`, inline alerts.
- **Admin:** stat cards, queue tables, status chips, academic forms, moderation actions, audit log.

The components are typed, reused, and documented in `docs/DESIGN_SYSTEM.md`. No duplicate component library or second styling system was found.

---

## 4. Design tokens and typography

The semantic token file is `apps/web/src/styles/tokens.css`.

- **Colour:** ink/paper/surface neutrals; one blue accent; sage, gold, success, warning, and danger used only for meaning. Contrast pairs are documented and meet WCAG AA for normal text.
- **Type:** Newsreader for display and long-form reading; Inter for UI and metadata; Noto Sans Bengali for Bangla. The type scale runs from 11px to 84px, with an 11px floor.
- **Spacing:** a 4–96px scale (`--space-1`…`--space-12`), with page gutters, card padding, and metadata gaps following the scale.
- **Radius:** 3px tags, 5px inputs/buttons, 8px cards, 12px dialogs, pills only for avatars/circular controls.
- **Elevation:** borders and paper tone carry hierarchy; shadows are reserved for overlays and floating surfaces.
- **Motion:** 160ms transitions with a shared easing curve; reduced-motion support is global.

Three unused layout tokens (`--sidebar-width`, `--reading-width`, `--page-width`) had drifted from the implemented rail and reading widths and were removed. No palette, font, spacing, radius, or shadow token was changed.

### Theme system

Appearance is a single source of truth in `apps/web/src/theme/ThemeContext.tsx`:

- **Modes:** Light, Dark, System. System resolves through `matchMedia('(prefers-color-scheme: dark)')` and updates live without a reload.
- **Persistence:** the explicit mode is stored under `qonnect-theme`; absent or unreadable storage falls back to System. Storage-blocked pages render safely.
- **Pre-paint:** `apps/web/public/theme-init.js` is an external, CSP-safe script that resolves the mode and sets `html[data-theme]` and `color-scheme` before React mounts, preventing a light flash under OS dark. External rather than inline because production CSP is `script-src 'self'`.
- **Control:** Settings owns an accessible three-option Appearance card with native radio behaviour, visible selected state, and a live status sentence. A quick account-menu control is not duplicated; the Settings control is the intentional single owner.
- **Tokens:** `tokens.css` defines full light and dark semantic palettes under `html[data-theme='light']` and `html[data-theme='dark']`. Dark is a warm charcoal/ink design with recalibrated accents and semantic states, not an inversion or CSS filter. Components consume tokens; only genuinely local control colours remain component-local.
- **Canvas:** the page background lives on `html`, so the resolved canvas propagates correctly and is visible to automated contrast tooling.
- **Media:** uploaded images are never inverted; only surrounding surfaces and controls change.
- **Theme colour:** the resolved theme updates the `theme-color` meta value (`#f4f1ea` light, `#14181d` dark).


---

## 5. Responsive and layout behaviour

| Range | Shell behaviour |
|---|---|
| ≥1240px | Full 236px rail; feed aside visible; 1280px shell |
| 1081–1239px | Rail retained; feed aside hidden; feed capped at a 780px reading measure |
| 721–1080px | Rail hidden; compact tablet section bar; 920px shell; feed capped at 780px |
| 431–720px | 16px gutters; fixed bottom navigation with safe-area padding |
| 320–430px | Small-mobile stacking; no horizontal overflow; badges and long names wrap |

### Confirmed responsive checks

- The previous **721–1080px navigation gap** is resolved. The rail disappears at 1080px, the tablet section bar appears from 721px, and the bottom navigation takes over at 720px. Every primary destination remains reachable.
- The feed's contextual aside hides below 1240px. Without a cap, the feed expanded to the full 920px shell at 1024px, producing overly long lines. The page is now capped at 780px and centred.
- At 320px, the profile department badge (`CSE · Computer Science & Engineering`) forced a 353px layout inside a 320px viewport. The badge now wraps inside the identity column.
- No overlap was found between the sticky header, tablet bar, mobile bottom bar, and page content at the tested widths.
- Fixed bottom navigation reserves at least 70px of main-content padding; all mobile navigation targets measured at least 44px high in the final sweep.

**Tested widths:** 320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px.

**Final sweep:** 171 layout checks, 17 real navigation clicks across rail/tablet/mobile, and zero failures or overflow. The sweep included landing, feed, explore, subjects, subject detail, post detail, composer, profile, notifications, settings, onboarding, admin, login, register, search results, filtered feed, and an image post.

**Final theme sweep:** 144/144 checks across 320, 360, 375, 390, 430, 512, 640, 720, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px in both themes. Each check required no horizontal overflow, exactly one visible `h1`, and the correct navigation mode; 0 failures.

### 200% zoom and reflow

Effective 200% zoom was verified by halving the CSS viewport (720×450, 640×450, and 512×384) across feed, post, composer, subjects, profile, notifications, and onboarding. All 21 checks passed: no horizontal overflow, one visible `h1`, mobile navigation present, and bottom-bar clearance retained. This is the same reflow a 1440/1280/1024px desktop sees at 200% browser zoom.

---

## 6. Confirmed findings and resolutions

### P0 — none

No issue blocked a primary route, lost data, or made the product unusable.

### P1 — high-impact usability and accessibility

| ID | Surface | Finding | Why it mattered | Resolution |
|---|---|---|---|---|
| UX-01 | Registration / login | The registration heading and login-page link said “Create your UIU account”, not the required “Create your Qonnect account”. | Inconsistent product naming at the most important conversion point. | **Fixed.** Heading, document title, and login link now use “Create your Qonnect account”. |
| UX-02 | Registration form | Department/Academic session and Password/Confirm password were misaligned because only one field in each pair rendered a helper hint above its control. | The two columns visibly failed to line up; users could mistake the fields for different rows. | **Fixed.** Paired fields share a `fieldGroup`; guidance moved below the row so both controls start on the same line. |
| UX-04 | App shell | The desktop rail hid at 1080px but the bottom navigation only appeared at 720px, leaving 721–1080px without primary navigation. | Tablet users lost Home, Explore, Subjects, and moderation access. | **Fixed.** Added a compact tablet section bar visible from 721px to 1080px. |
| UX-05 | Feed | When the right aside hid below 1240px, the feed stretched to the full 920px shell at 1024px. | Lines became too long to scan comfortably; the layout felt like a different product. | **Fixed.** The feed is capped at 780px and centred when the aside is hidden. |
| UX-07 | All forms | `Field` rendered hint/error IDs but did not connect them to the control with `aria-describedby`, despite the design-system claim. | Screen-reader users did not hear helper text or field errors in context. | **Fixed.** `Field` attaches `aria-describedby` and `aria-invalid` to the native control, including controls inside adornment wrappers. Existing IDs are merged, not overwritten. |

### P2 — medium-impact polish and consistency

| ID | Surface | Finding | Resolution |
|---|---|---|---|
| UX-03 | Registration | The session placeholder “Optional — not selected” clipped inside the narrow two-column select. | **Fixed.** Placeholder is now “Not selected”; the optional note below the row carries the explanation. |
| UX-06 | Header / shell | At desktop and phone widths the header repeated the write action already owned by the rail or bottom bar. | **Fixed.** The header write action is hidden at ≥1081px and ≤720px; it remains available at tablet widths where the rail is hidden. |
| UX-08 | Profile | The long department badge overflowed a 320px viewport. | **Fixed.** Profile department badges wrap within the identity column; short badges remain single-line. |
| UX-09 | Feed / Subjects / Profile | Page-level “Write a post” CTAs duplicated the persistent rail, tablet-header, or bottom-bar action. The first pass had kept the feed CTA as intentional; the full journey pass showed the duplication still read as competing primary actions. | **Fixed.** Removed the duplicate page-level CTAs and their dead CSS. The shell and feed composer prompt now own the write entry point. |
| UX-10 | Mobile/tablet tab strips | Horizontally scrollable tabs hid their overflow with no affordance. | **Fixed.** `ScrollableTabs` adds a real chevron button outside the tab row while tabs remain off screen, with reduced-motion-aware scrolling. Feed type tabs now wrap instead. |
| UX-11 | Feed | The composer entry point was a conventional button and did not explain what can be shared. | **Fixed.** Added a real prompt card (“What would you like to share with the UIU community?”) with four links to `/new?type=…`. It creates no fake composer state. |
| UX-14 | Design tokens | Three layout tokens were unused and had drifted from measured widths. | **Fixed.** Removed them; the design system documents measured widths. |
| UX-15 | Post cards | Post tags were visual chips without list semantics. | **Fixed.** Tags now expose `role="list"`/`role="listitem"` with an accessible group label. |
| UX-16 | Profile | Section tabs were generic buttons without a group name or pressed state, and panels were unlabelled. | **Fixed.** Tabs use `role="group"` with `aria-pressed`; panels use `role="region"` with names. |
| UX-17 | Image lightbox | Opening from a thumbnail returned focus to the pre-modal element in the click path, but the explicit trigger was not preserved for all programmatic paths. | **Fixed.** The lightbox records the opening thumbnail and returns focus to it after Escape/close. The focus trap, arrow navigation, background inertness, and scroll lock were re-verified. |
| UX-18 | Composer | Empty submission revealed only the first validation problem and left focus on the page. The subject error read “That selection is not valid.” | **Fixed.** The composer collects all field problems in one pass, uses field-specific copy, and focuses the first invalid control. |
| UX-21 | Settings | Display name/Handle, Department/Academic session, and New/Confirm password shared two-column rows, but a hint above one control pushed it below its partner. | **Fixed.** `Field` supports below-control guidance, and the Settings paired rows use it. Every desktop pair now shares the same top and height; mobile stacks in DOM order. |

### P3 — design opportunities and follow-ups

| ID | Opportunity | Status |
|---|---|---|
| UX-12 | Automated accessibility coverage was absent. | **Addressed for this pass.** axe-core 4.10.2 was run over 32 route/viewport combinations, then 44 additional theme scans at 1440/390 in light and dark: **0 violations, 0 nodes**. The 26 December axe-core 4.14.1 sweep repeated 50 scans across 320/390/768/1440 plus `/admin` in both themes with 0 violations. It is not yet committed as a CI/Playwright suite. |
| UX-13 | Screenshot evidence is post-change only. | **Documented.** No true pre-change set exists because the workspace has no Git metadata and the audit began from a reported defect. The final after-set is in `docs/screenshots/ui-refinement/`. |
| UX-19 | Feed and subject metrics used ambiguous labels such as “Posts” and “Questions”. | **Resolved.** Subject metric now reads “Questions posted”; feed/composer labels distinguish post types and sessions. |
| UX-20 | Active filter chips and some icon-only state labels had no accessible names. | **Resolved.** Active filters, subject filter group, composer tag preview, register steps, session-loading indicators, and landing feature content have explicit roles/names. |

---

## 7. Navigation and information architecture

- **Desktop:** rail provides brand context, write action, Home, Explore, Subjects, notifications, moderation, account summary, settings, and sign out.
- **Tablet:** compact section bar provides Home, Explore, Subjects, and moderation when authorized; header retains search, write, notifications, and account.
- **Mobile:** bottom bar provides Home, Explore, a distinct central Write action, Subjects, and Alerts/Sign in; header retains search, notifications, and account.
- **Signed out:** join/sign-in actions replace account controls; guest rail card explains the UIU verification requirement.
- **Active state:** every navigation system uses both colour and a structural marker (rail inset rule, tablet underline, mobile ink weight), not colour alone.
- **Route focus:** route changes move focus to `#main-content`; a skip link is present.

The final journey pass clicked through rail, tablet, and mobile navigation directly. All 17 navigation clicks landed on the expected routes: Home, Explore, Subjects, Notifications, and Write. No competing navigation systems are visible at the same breakpoint.

---

## 8. Post cards and image galleries

**Post cards**

- Author, time, subject code, and session are grouped above the title; type is separated to the right.
- Title and body link independently; upvote, comments, answers, and subject retain separate targets.
- Upvote is the only reaction. Accepted-answer and faculty-verified markers remain visually distinct from engagement counts.
- Long titles and excerpts wrap; the title/excerpt measure is capped at 650px.
- Image previews use thumbnails, reserved width/height, lazy loading, and a compact three-image cap with a `+N` marker.
- Tags are a labelled list; engagement labels include the count and the word “Upvote”, so zero is never an unlabelled icon.
- Loading, empty, error, filtered-empty, and pagination states are present.

**Image gallery and lightbox**

- One, two, and three-plus image layouts are deliberate; the feed preview caps at three while the viewer navigates the full set.
- Images preserve aspect ratio and use supplied alt text with a subject/title fallback. Academic diagrams are not cropped to a fixed aspect ratio.
- The viewer is a labelled modal with focus entry, focus trap, Escape close, arrow navigation, background inertness, scroll lock, and focus return to the thumbnail that opened it.
- Keyboard test: Tab cycled through Previous → Next → Close inside the dialog; ArrowRight changed “1 / 2” to “2 / 2” and updated the image alt; Escape closed the viewer and returned focus to the opening thumbnail.
- Single-image and two-image upload paths were exercised with real files, alt text, preview, publish, and render.

---

## 9. States and feedback

Reviewed and found consistent:

- Initial skeletons for feed, post, profile, subject, notifications, and admin.
- Empty states with a real next action.
- API error states with retry.
- Disabled and pending button states.
- Field-level validation and form-level alerts; the composer now reveals all errors at once and focuses the first invalid field.
- Upvote pending/failure feedback and server-state resync; optimistic state was observed toggling 2 → 1 and back to 2.
- Toast live region and dismiss action.
- Composer upload progress, failure, retry, alt text, removal, and multi-file upload states.
- Account-status banners for pending, rejected, and suspended members.
- Admin report queue with Open/Resolved/Dismissed/All filters, content review context, and destructive confirmations.

---

## 10. Accessibility

**Automated scan**

- **26 December 2026 (axe-core 4.14.1):** **50 scans — 0 violations, 0 nodes** across landing, feed, explore, subjects, post, and settings at 320, 390, 768, and 1440 plus `/admin` at 1440, in both light and dark themes. The two findings from the first post-upgrade run were fixed: the Logo's decorative dot is now rendered via `.dot::before` so the accessible name matches the visible “Qonnect” wordmark (`label-content-name-mismatch`), and author links use `display: inline-block; min-height: 24px; line-height: 24px` to satisfy `target-size` while truncating long names at 320px.
- Earlier passes: axe-core 4.10.2 across 32 route/viewport combinations and **44 theme scans** at 1440/390 in both light and dark — **0 violations, 0 nodes**. Earlier fixes covered `aria-prohibited-attr` on bare labels, duplicate content, and semantic alert class composition.
- Earlier theme scans reported remaining `incomplete` items only for native select background images axe cannot compute; select text contrast is 5.80:1 light / 6.90:1 dark. The 26 December script records violations; no violations were reported.
- The earlier “logo glyph” and pseudo-element incomplete reports were resolved: the footer wordmark selector is scoped as `.footerBrand > span`, and decorative pseudo-content is excluded from the text measurement.

**Manual verification**

- `Field` links hints and errors through merged `aria-describedby` and sets `aria-invalid`; rendered DOM was checked for register, composer, and settings controls.
- Icon-only controls have accessible names; mobile unread state is accompanied by text and an accessible notification label.
- Focus-visible styles, skip link, route focus, dialog focus traps, Escape handling, focus return, scroll lock, and background inertness are present.
- Keyboard navigation covers navigation, composer, filters, image viewer, report flow, and admin dialogs.
- Motion respects the system preference: with `prefers-reduced-motion: reduce` emulated, 0 elements retained meaningful animation, 0 retained transitions over 0.05s, scroll behaviour became `auto`, and the lightbox animation was `none`.
- At 200% effective zoom, all content reflows without clipping or horizontal scrolling.
- Contrast: actual rendered text meets WCAG AA (muted 5.22–5.80:1, faint 5.47–6.07:1, accent 6.25–6.93:1, ink 14.02–15.56:1); gold is used decoratively and never as the sole text signal.

**Remaining gap**

- axe and the responsive/zoom scripts are one-off verification tools, not committed CI jobs. A Playwright + axe suite remains the next test-infrastructure step. No known UI accessibility defect remains.

---

## 11. Styling consistency and duplication

- All reviewed surfaces use the same semantic tokens, radius scale, and button/field patterns.
- The tablet bar reuses the existing nav data and active-state language rather than introducing a second component tree.
- Registration row guidance uses one `fieldGroup`/`rowHint` pattern instead of per-field layout exceptions.
- The profile badge uses the existing `Badge` primitive with an optional class, rather than a one-off badge.
- Duplicate page-level write CTAs and their dead `.write` CSS were removed from Feed, Subjects, and Profile. The feed composer prompt links to the existing composer.
- The scrollable-tabs chevron is a single shared component rather than page-specific fade masks. It sits outside the scroll container so it never covers a tab target.
- No `!important` escape, global selector escape, or new CSS framework was introduced.
- No dead CSS was added. Existing one-off values that remain are component-local (for example lightbox controls) and justified.
- 26 December 2026 cleanup removed seven genuinely unreferenced CSS Module classes (`buttonGhost`, `buttonDanger`, `buttonInk`, `buttonBlock`, `iconButton`, `checkboxRow`, `alertSuccess`). Unused semantic tokens remain documented as reserved design-system scale/theme entries rather than page-level dead CSS. Dynamic classes (`avatar_*`, `badge_*`) were verified as false positives and kept.

---

## 12. Performance impact

- The UI refinement changes are CSS, small JSX, ARIA wiring, or shared-component logic; no UI dependency was added. The separate 26 December stack refresh upgraded existing dependencies only (React Router 7, Vite 8, etc.).
- Route-level lazy loading and the existing bundle split are unchanged.
- Latest production measurements (26 December 2026, after React Router 7): entry chunk 335.29 kB raw / 104.59 kB gzip; largest lazy route (`PostPage`) 195.73 kB raw / 57.52 kB gzip; entry CSS 57.92 kB raw / 12.16 kB gzip. Earlier 11 December measurement was ≈293.06 kB / 87.64 kB entry, ≈198.86 kB / 59.71 kB `PostPage`, and ≈59.74 kB / 12.19 kB CSS. No Vite chunk-size warning in either.
- The responsive checks introduced no layout-shift-prone images or new client fetches.
- The tablet navigation and scrollable tabs reuse existing route data and add no requests.

---

## 13. Recommended sequence

Completed:

1. Fix registration naming and paired-field alignment.
2. Restore primary navigation at tablet widths.
3. Cap the feed reading measure when the aside hides.
4. Remove duplicate write actions.
5. Wire field hints/errors to controls.
6. Fix the 320px profile overflow.
7. Refine feed composition and post cards.
8. Add a real scroll affordance to tab strips.
9. Correct lightbox focus return and composer validation feedback.
10. Run the 15 journeys, axe, zoom, reduced-motion, and full responsive sweeps.
11. Document and verify.

Next priority:

1. Commit the axe/responsive checks as Playwright tests with visual snapshots.
2. Add a CSS regression or screenshot-comparison baseline once the design is frozen.
3. Expand automated coverage to upload, moderation, and account-state journeys.

---

## 14. Verification evidence

- **26 December 2026 responsive + admin sweep:** 156/156 route checks (6 routes × 13 widths × 2 themes) and 26/26 `/admin` checks (13 widths × 2 themes); zero overflow, zero theme mismatches, zero console errors. Widths 320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, 1600.
- **Earlier responsive:** 171/171 checks passed; 17 navigation clicks; zero horizontal overflow.
- **Earlier theme responsive:** 144/144 checks across 16 widths (adding 512, 640, 720) in light and dark; zero overflow, one visible `h1`, correct navigation mode.
- **Zoom:** 12/12 checks in the 26 December sweep at 640×450 CSS px in both themes (landing, feed, explore, subjects, post, settings), zero overflow; 21/21 earlier at 720, 640, and 512 CSS px with mobile navigation and bottom clearance retained.
- **Axe:** 26 December 50 scans — **0 violations, 0 nodes** across landing, feed, explore, subjects, post, settings at 320/390/768/1440 and admin at 1440 in both themes; earlier 32 combinations + 44 theme scans were also clean. Earlier incomplete reports were native select background images only, with 5.80:1 light / 6.90:1 dark computed text contrast.
- **Reduced motion:** 8/8 checks in light and dark — no long transitions, `scroll-behavior: auto`, lightbox animation `none`.
- **Lightbox:** 4/4 checks (390 and 1280, both themes) — focus enters on Close, `#root` inert, focus trapped, ArrowRight advances `1 / 2 → 2 / 2`, Escape closes, focus returns to the opening thumbnail.
- **Theme behaviour:** System defaults to light, followed live `light → dark → light` without reload, survives reload; explicit Dark persists; storage-blocked fallback renders; pre-paint bootstrap applies dark under OS dark.
- **CSP smoke:** 3/3 routes (`/`, two-image post, `/settings`) loaded with 0 console/page errors and correct titles/theme under the production CSP configuration.
- **Email flow:** registration queued with masked recipient; resend returned generic `202` and started 60 s cooldown; link open made no POST; one explicit confirmation succeeded and removed the token; invalid and reused links showed distinct states in dark theme.
- **Journeys:** all 15 validated through the real UI/API (11 December pass), including create/edit/delete, single/two-image upload, and keyboard lightbox.
- **Registration geometry at desktop:** Department and Academic session shared `top: 757.33`, `height: 42.5`; Password and Confirm password shared `top: 867.63`, `height: 42.5`.
- **Settings paired fields:** a targeted 13-width recheck found every two-column pair sharing the same top and height (for example, at 1296px: Display name/Handle `top: 436.84`, both `height: 42.5`; Department/Academic session `top: 751.94`; New/Confirm password `top: 1142`), with correct one-column stacking at 320–430px and no overflow.
- **Screenshots:** `docs/screenshots/ui-refinement/` — registration desktop/mobile, feed desktop/tablet 1024/tablet 768/mobile, profile at 320, settings desktop, post desktop, explore desktop, lightbox desktop, composer validation desktop/mobile, and admin report queue. The final theme pass also captured 18 representative light/dark screenshots in temporary QA storage; those QA images were not committed.
- **Checks:** `npm run check` passes on the plain command: typecheck, lint, **78/78 API tests across 10 suites** on an ephemeral isolated PGlite database and uploads, and production builds; `npm audit` and `npm audit --omit=dev` report 0 vulnerabilities. Tests ignore the checkout `.env`'s unavailable external PostgreSQL at 127.0.0.1:55432 and leave workspace `data/pglite`/`uploads/` untouched; a non-empty shell `DATABASE_URL` can still target a disposable PostgreSQL test database.

---

## 15. Known remaining issues and deferred work

**Test/tooling follow-ups**

1. No Playwright browser suite is committed. Journeys were validated manually and with one-off CDP scripts.
2. The axe, responsive, zoom, and reduced-motion scripts live in `/tmp/opencode` for this audit, not in the repository or CI (the 26 December sweep used axe-core 4.14.1 and Playwright Core 1.66.1 in `/tmp/opencode/qonnect-qa/`).
3. No visual-regression baseline; screenshots are evidence, not assertions.
4. No real-provider email test or multi-instance/media-storage test.

**Product/backend work intentionally deferred**

- Bookmarks/saves, mobile filter sheets, composer live preview, recently viewed content, granular notification preferences, AI answers, downvotes, direct messaging, video feeds, streaks, and multi-university UX. These need product approval, schema changes, or backend work; no simulated controls were added.

**No blocking UI defect remains.**

---

## 16. Appendix — finding metadata

| ID | Files touched | Risk | Change type |
|---|---|---|---|
| UX-01 | `apps/web/src/pages/RegisterPage.tsx`, `apps/web/src/pages/LoginPage.tsx` | Low | Visual/copy only |
| UX-02 | `apps/web/src/pages/RegisterPage.tsx`, `apps/web/src/auth/AuthForms.module.css` | Medium | Visual/layout only |
| UX-03 | `apps/web/src/pages/RegisterPage.tsx` | Low | Visual/copy only |
| UX-04 | `apps/web/src/layout/AppLayout.tsx`, `apps/web/src/layout/AppLayout.module.css` | Medium | Frontend navigation only; reuses existing route/authorisation data |
| UX-05 | `apps/web/src/pages/FeedPage.module.css` | Low | Visual/layout only |
| UX-06 | `apps/web/src/components/SiteHeader.module.css` | Low | Visual/layout only |
| UX-07 | `apps/web/src/components/ui.tsx` | Medium | Frontend accessibility logic; no API change |
| UX-08 | `apps/web/src/components/ui.tsx`, `apps/web/src/pages/ProfilePage.tsx`, `apps/web/src/pages/ProfilePage.module.css` | Low | Visual/layout only |
| UX-09 | `apps/web/src/pages/FeedPage.tsx`, `SubjectsPage.tsx`, `ProfilePage.tsx` and their modules | Low | Removed duplicate actions and dead CSS |
| UX-10 | `apps/web/src/components/ScrollableTabs.tsx`, `apps/web/src/lib/useScrollEdges.ts`, `apps/web/src/components/ui.module.css`, explore/subject/admin pages | Low | Frontend-only affordance |
| UX-11 | `apps/web/src/pages/FeedPage.tsx`, `FeedPage.module.css` | Low | Frontend-only; links to the real composer |
| UX-12 | Test tooling | Low | Verification only; no app dependency |
| UX-13 | `docs/UI_UX_AUDIT.md`, `docs/screenshots/ui-refinement/` | N/A | Documentation |
| UX-14 | `apps/web/src/styles/tokens.css`, `docs/DESIGN_SYSTEM.md` | Low | Token cleanup; no visual change |
| UX-15 | `apps/web/src/components/PostCard.tsx` | Low | ARIA semantics |
| UX-16 | `apps/web/src/pages/ProfilePage.tsx` | Low | ARIA semantics |
| UX-17 | `apps/web/src/components/ImageGallery.tsx` | Low | Focus management |
| UX-18 | `apps/web/src/pages/ComposerPage.tsx` | Low | Validation feedback and focus |
| UX-19 | `apps/web/src/pages/SubjectsPage.tsx`, `SubjectPage.tsx` | Low | Copy clarity |
| UX-20 | Multiple page/component files | Low | ARIA labels and roles |
| UX-21 | `apps/web/src/components/ui.tsx`, `apps/web/src/pages/SettingsPage.tsx` | Low | Optional hint placement; Settings-only visual alignment |

No finding in this UI/UX appendix required an API, database, authentication, or business-rule change. The separate theme and email phases are additive: semantic dark tokens, an `email_outbox` table, a delivery-status route, and fail-closed SMTP configuration, recorded in D-28/D-29.

---

## 17. Conclusion

The interface remains recognisably Qonnect: warm, editorial, academic, and calm. This work did not redesign it. It corrected the registration flow's naming and alignment, restored navigation at tablet widths, protected the feed's reading measure, consolidated write actions, made the feed feel like a community space, improved tab and gallery affordances, strengthened form and state accessibility, and removed narrow-screen overflow. The core experience is complete; the remaining work is automated test coverage and product-approved enhancements.
