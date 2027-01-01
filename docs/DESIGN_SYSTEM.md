# Qonnect Design System

**Direction:** Premium, minimal, editorial.  
**Implementation:** CSS Modules with semantic custom properties in `apps/web/src/styles/tokens.css`.  
**Last updated:** 29 December 2026

---

## 1. Brand character

Qonnect should feel like a carefully art-directed academic publication that happens to be social. The room is warm, the type is confident, and the interface stays quiet so student writing and diagrams carry the page.

Three adjectives guide decisions:

- **Editorial:** serif display and reading type, generous line height, rules and margins instead of stacked boxes.
- **Academic:** visible subject, session, trust, and authorship context; no entertainment-first styling.
- **Calm:** one primary accent, restrained semantic colour, flat rules instead of gradient fills, no glassmorphism, no gamification.

### Wordmark

The wordmark is the word **Qonnect** set in Newsreader with a UIU orange full stop: `Qonnect.` The Q is used alone as the compact app mark inside a UIU slate rounded square. The dot is the only ornamental element and echoes the idea of a finished thought.

### Voice

- Direct, literate, and kind.
- Prefer “question”, “answer”, “explanation”, “subject”, and “session”.
- Explain why a state exists instead of only naming it: “Your student ID is still under review. You can browse while you wait.”
- Never imply that upvotes prove correctness.
- Empty states offer a next action; error states say what can be done.
- Avoid hype, exclamation marks, emoji, and academic gatekeeping.

Examples:

| Context | Copy |
|---|---|
| Upvote | “Upvote this post. 0 community upvotes.” |
| Engagement note | “Upvotes show community engagement — not academic correctness.” |
| Pending account | “Your student ID is still under review. You can browse while you wait.” |
| Incorrect evaluation | “Explain what is incorrect so the answer can be improved.” |
| Empty answers | “No answers yet. If you know a way through, write the explanation you wished you had.” |

---

## 2. Colour

All colours live as semantic tokens. Components should never introduce one-off hex values unless a token is genuinely local to that component.

### UIU palette source

Core colours come from United International University's public site theme variables (`uiu.ac.bd/wp-content/themes/uiu-main/css/variables.css`): UIU Orange `#f68b1f`, Slate `#2f4858`, Cream `#fffbf6`, Rust `#994d33`, plus supporting Coral `#f3615f`, Magenta `#c85688`, Purple `#865994`, Indigo `#485680`, and UIU Dark `#160c0c`.

Qonnect keeps its warm paper/ink neutrals, serif typography, and editorial layout, and remaps its accent families to those UIU colours:

- **Primary interactive (UIU Orange):** `--accent` is a deepened burnt orange (`#ad4708`) so links, tags, focus, and primary buttons meet WCAG AA on paper and surface. Pure `#f68b1f` is reserved for decorative marks, rules, dots, and underlines (`--gold`).
- **Secondary (UIU Slate):** `--sage` and the landing CTA band use `#2f4858`.
- **Knowledge and faculty (Rust on Cream):** `--gold-text` uses `#994d33` on `--gold-soft` (`#fffbf6`).
- **Avatars:** the four avatar tones map to official UIU Slate, Rust, Indigo, and Purple.
- **Header and navigation:** the sticky masthead uses UIU Cream in light mode (warm charcoal in dark), a slate community chip, and burnt-orange primary actions. Active navigation uses `accent-soft` with `accent-deep` text and a UIU Orange marker.
- **Transactional email:** the same paper, ink, burnt-orange accent, UIU orange wordmark dot, and rust eyebrow are mirrored in `apps/api/src/lib/emailTemplates.ts`.

Semantic success, warning, and danger tones remain distinct so status never depends on the brand hue.

| Token | Value | Role |
|---|---|---|
| `--ink` | `#1d232b` | Primary text and headings |
| `--ink-soft` | `#3b434c` | Long-form body copy |
| `--ink-deep` | `#121820` | Brand moments, dark buttons, code blocks |
| `--paper` | `#f4f1ea` | App canvas |
| `--paper-deep` | `#ece7dc` | Recessed areas |
| `--surface` | `#fffdf8` | Cards, menus, dialogs |
| `--surface-soft` | `#faf7f0` | Quiet panels and inputs |
| `--surface-raised` | `#ffffff` | Raised overlays |
| `--header-surface` | `#fffbf6` | Sticky header and navigation chrome (UIU Cream) |
| `--header-border` | `#eadcc9` | Header and navigation hairline |
| `--brand-mark-bg` | `#2f4858` | Wordmark Q tile (UIU Slate) |
| `--brand-mark-text` | `#fffbf6` | Wordmark Q letterform (UIU Cream) |
| `--accent` | `#ad4708` | Links, active states, primary information |
| `--accent-deep` | `#8a3605` | Accent text on soft backgrounds, pressed states |
| `--accent-soft` | `#fdf0e2` | Question tags, informational banners |
| `--accent-line` | `#f0c497` | Accent borders |
| `--sage` | `#2f4858` | Discussion accents, quiet community colour (UIU Slate) |
| `--sage-soft` | `#e9f0f4` | Discussion tags |
| `--gold` | `#f68b1f` | Brand dot, rules, decorative emphasis (UIU Orange) |
| `--gold-soft` | `#fffbf6` | Knowledge tags, faculty emphasis (UIU Cream) |
| `--gold-line` | `#f2cda6` | Knowledge and faculty borders |
| `--gold-text` | `#994d33` | Knowledge and faculty text (UIU Rust) |
| `--text` | `--ink` | Default text |
| `--text-muted` | `#5f6662` | Metadata and supporting copy |
| `--text-faint` | `#5c635f` | Tertiary metadata; still AA on paper and paper-deep |
| `--border` | `#e1dcd1` | Default separators |
| `--border-strong` | `#cbc4b6` | Emphasised borders |
| `--focus` | `#ad4708` | Focus ring |
| `--success` | `#27654e` | Accepted, verified, success |
| `--success-soft` | `#e8f1ec` | Success backgrounds |
| `--warning` | `#8d5c1f` | Pending review, caution |
| `--warning-soft` | `#f6ecdc` | Warning backgrounds |
| `--danger` | `#a3403b` | Errors and destructive actions |
| `--danger-soft` | `#f7e8e6` | Error backgrounds |

### Contrast audit

Measured with WCAG relative luminance:

| Pair | Ratio | Result |
|---|---:|---|
| Ink on paper | 14.02:1 | AAA |
| Ink on surface | 15.56:1 | AAA |
| Ink-soft on paper | 8.89:1 | AAA |
| Text-muted on paper | 5.22:1 | AA |
| Text-muted on paper-deep | 4.78:1 | AA |
| Text-faint on paper | 5.47:1 | AA |
| Text-faint on paper-deep | 5.00:1 | AA |
| Accent on surface | 5.61:1 | AA |
| Accent on paper | 5.06:1 | AA |
| Accent on header | 5.54:1 | AA |
| Text-muted on header | 5.72:1 | AA |
| On-accent on accent | 5.61:1 | AA |
| Brand-mark text on slate | 9.31:1 | AAA |
| Surface on ink-deep | 17.55:1 | AAA |
| Success on success-soft | 5.96:1 | AA |
| Warning on warning-soft | 4.87:1 | AA |
| Danger on danger-soft | 5.26:1 | AA |
| Slate on sage-soft | 8.33:1 | AAA |
| Gold-text on gold-soft | 5.88:1 | AA |

UIU Orange is used decoratively and for large/non-text marks; small gold-family text uses UIU Rust `#994d33` on `--gold-soft`. No information is communicated by colour alone.

### Dark theme

Dark mode is a first-class palette, not an inversion or a CSS filter. It keeps the warm charcoal and ink surfaces, avoids pure black and pure white, and recalibrates the UIU accent tones for dark surfaces.

| Token | Dark value | Role |
|---|---|---|
| `--ink` | `#ece7dc` | Primary text |
| `--ink-soft` | `#c6bfb3` | Long-form body copy |
| `--paper` | `#14181d` | App canvas |
| `--paper-deep` | `#101317` | Recessed areas |
| `--surface` | `#1b2026` | Cards and menus |
| `--surface-soft` | `#222930` | Quiet panels and inputs |
| `--surface-raised` | `#272f37` | Raised overlays |
| `--header-surface` | `#181d23` | Header and navigation chrome |
| `--header-border` | `#343e47` | Header and navigation hairline |
| `--brand-mark-bg` | `#3c5668` | Wordmark Q tile (deep UIU slate) |
| `--brand-mark-text` | `#f5f0e5` | Wordmark Q letterform |
| `--accent` | `#ffb163` | Links and active information (light UIU orange) |
| `--accent-deep` | `#ffc27d` | Hover and soft-background accent text |
| `--accent-soft` | `#382616` | Informational surfaces |
| `--sage` | `#a9c6d8` | Discussion accents (light UIU slate) |
| `--gold` | `#f68b1f` | Brand dot and decorative rules (UIU Orange) |
| `--gold-soft` | `#3a2817` | Knowledge tags and faculty emphasis |
| `--gold-text` | `#ffc286` | Knowledge and faculty text |
| `--text-muted` | `#b7b1a5` | Metadata |
| `--text-faint` | `#a49e92` | Tertiary metadata |
| `--border` | `#313a42` | Default separators |
| `--success` | `#8ecbac` | Success and verified |
| `--warning` | `#e2bb7d` | Pending review |
| `--danger` | `#f0a29c` | Errors and destructive actions |

Measured dark-theme contrast:

| Pair | Ratio | Result |
|---|---:|---|
| Ink on paper | 14.46:1 | AAA |
| Ink on surface | 13.29:1 | AAA |
| Ink-soft on paper | 9.76:1 | AAA |
| Text-muted on paper | 8.36:1 | AAA |
| Text-faint on paper | 6.69:1 | AA |
| Text-faint on surface-soft | 5.52:1 | AA |
| Accent on surface | 9.15:1 | AAA |
| Accent on paper | 9.95:1 | AAA |
| Accent on header | 9.46:1 | AAA |
| Text-muted on header | 7.95:1 | AAA |
| Accent-deep on accent-soft | 9.10:1 | AAA |
| Sage on sage-soft | 8.03:1 | AAA |
| Brand-mark text on slate | 6.79:1 | AA |
| Success on success-soft | 7.52:1 | AAA |
| Warning on warning-soft | 7.91:1 | AAA |
| Danger on danger-soft | 7.18:1 | AAA |
| Gold text on gold-soft | 8.90:1 | AAA |
| On-accent on accent | 10.45:1 | AAA |

Theme rules:

- All component CSS consumes semantic tokens; no `invert()` or global filter substitutes for a theme.
- Uploaded images, diagrams, and screenshots are never altered; only surrounding surfaces and controls change.
- Page canvases are applied on `html[data-theme]`, so the propagated background is visible to contrast tooling.
- Avatar fills are tuned against `--on-avatar` to preserve light initials at 4.5:1 or better.
- Inline SVG marks select a dark-safe stroke/fill variant rather than inheriting a light-only literal.

### Theme runtime

- One source of truth: `ThemeProvider` exposes `mode` (`light`, `dark`, `system`), the resolved theme, and a setter.
- Persistence: explicit modes are stored under `qonnect-theme`; an absent value means System. Storage failures fall back to System without breaking rendering.
- System mode listens to `matchMedia('(prefers-color-scheme: dark)')`, updates live, and survives reload.
- `apps/web/public/theme-init.js` is a small external bootstrap loaded before the app. It sets `html[data-theme]`, `color-scheme`, and the resolved `theme-color` before first paint. It is external because the production CSP permits only same-origin scripts.
- Switching modes changes tokens only: no reload, no route change, no form reset, and no layout jump.
- The Appearance control lives in Settings and is the single intentional UI owner; the account menu does not duplicate it.



### Post-type colour logic

Post types use text labels and a small icon first. Tone is secondary and deliberately quiet:

- **Question:** UIU orange-tinted `accent-soft` / burnt-orange `accent-deep`.
- **Discussion:** UIU slate (`sage` tokens).
- **Knowledge:** warm UIU cream with rust text.
- **Image:** neutral surface with muted text.

The system never assigns a bright rainbow colour per type.

---

## 3. Typography

Fonts are self-hosted through Fontsource, so the app does not depend on Google Fonts at runtime.

| Role | Family | Token |
|---|---|---|
| Display headings, post titles, long-form reading | Newsreader Variable | `--font-serif` |
| UI, labels, buttons, metadata, admin tables | Inter Variable | `--font-sans` |
| Bangla content | Noto Sans Bengali Variable | `--font-bangla` |

Newsreader Italic is loaded for editorial emphasis. `:lang(bn)` and `[lang='bn']` switch to the Bangla family.

### Type scale

| Token | Size | Typical use |
|---|---|---|
| `--text-2xs` | 11px | Small tags, eyebrow labels |
| `--text-xs` | 12px | Metadata, helper text |
| `--text-sm` | 13px | Secondary UI, table text |
| `--text-base` | 15px | Default UI |
| `--text-md` | 17px | Emphasised UI copy |
| `--text-lg` | 20px | Card headings |
| `--text-xl` | 24px | Section headings |
| `--text-2xl` | 32px | Page headings |
| `--text-3xl` | 44px | Display headings |
| `--text-4xl` | 60px | Hero |
| `--text-5xl` | 84px | Largest editorial moments |

Rules:

- Headings use Newsreader 600 with tight `-0.015em` tracking and `text-wrap: balance`.
- Body UI uses Inter at 1.6 line height.
- Long-form Markdown uses Newsreader at `1.125rem` with `1.78` line height, max reading width `720px`.
- Uppercase is reserved for short eyebrow labels, never long metadata or body copy.
- Avoid font sizes below 11px.

---

## 4. Spacing, radius, and elevation

### Spacing scale

`4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96px` exposed as `--space-1` through `--space-12`.

- Page gutters: 16 px mobile, 20–40 px tablet/desktop.
- Feed card padding: 24–32 px desktop, 18–20 px mobile.
- Vertical rhythm between major sections: 32–48 px.
- Metadata gaps: 4–8 px, never arbitrary fractions.

### Layout widths

| Layout | Value | Purpose |
|---|---|---|
| Product shell | 1280px | App shell and site header maximum |
| Marketing/auth shell | 1180px | Landing page and auth flows |
| Desktop rail | 236px | Product navigation column |
| Post reading column | 720px | Long-form post body |
| Post title measure | 760px | Article headline |
| Feed cap | 780px | Feed measure when the contextual aside is hidden |

### Radius

| Token | Value | Use |
|---|---|---|
| `--radius-xs` | 3px | Tags, small chips, code |
| `--radius-sm` | 5px | Inputs, compact buttons |
| `--radius-md` | 8px | Cards, menus |
| `--radius-lg` | 12px | Dialogs, image viewers |
| `--radius-pill` | 999px | Avatars and truly circular controls only |

The interface is not fully rounded. Pills are not used for ordinary buttons or cards.

### Elevation

| Token | Value | Use |
|---|---|---|
| `--shadow-xs` | `0 1px 2px rgb(29 35 43 / 5%)` | Quiet sticky bars |
| `--shadow-sm` | `0 2px 8px rgb(29 35 43 / 6%)` | Menus, hover lift |
| `--shadow-md` | `0 16px 48px rgb(29 35 43 / 12%)` | Dialogs, lightbox |

Borders and paper tone carry most hierarchy. Shadows are reserved for overlays, floating controls, and the subtle lift under the sticky masthead (`--header-shadow`).

### Reserved scale tokens

The spacing, type-size, and semantic-token files define a few scale values (for example some `--space-*`, large display `--text-*`, `--shadow-sm`, and alternate surface/contrast aliases) that no current component consumes. They are intentionally retained as reserved design-system scale/theme values rather than treated as dead CSS. In contrast, component-level CSS Module classes with no references were removed in the 26 December 2026 cleanup (`.buttonGhost`, `.buttonDanger`, `.buttonInk`, `.buttonBlock`, `.iconButton`, `.checkboxRow`, `.alertSuccess`).

### Texture

A fixed SVG grain sits behind the app at low opacity. It provides paper warmth without reducing text contrast and never intercepts pointer events.

---

## 5. Breakpoints and responsive behaviour

The CSS uses component-level max-width queries. The practical system is:

| Range | Name | Shell behaviour |
|---|---|---|
| ≥1240px | Large desktop | Full 236px rail; feed aside visible; wide editorial margins |
| 1081–1239px | Desktop | Rail retained; feed aside hidden; feed capped at 780px |
| 721–1080px | Tablet / compact laptop | Rail hidden; compact section navigation bar; 920px shell; feed capped at 780px |
| 431–720px | Mobile | 16px gutters; bottom navigation; 60px top bar; fixed action space reserved |
| 320–430px | Small mobile | Compact labels, stacked metadata and control rows; long badges wrap |

Key queries in code: `1239px` (feed aside hides and feed measure caps at 780px), `1080px` (rail removal and tablet bar), `960px` (desktop search collapses into an expandable row and the landing nav moves to a compact sub-row), `720px` (tablet bar removal, mobile navigation, and header compression), `640px`/`620px` (card and two-column stacks), `420px` (smallest header labels).

Responsive rules:

- Never shrink the desktop layout into illegibility; recompose it.
- Never leave a width range without primary navigation: rail above 1080px, tablet bar from 721–1080px, bottom bar at ≤720px.
- When a contextual aside is removed, cap the remaining reading column rather than letting it stretch.
- Tap targets are at least 36–44 px where practical.
- Metadata wraps instead of overflowing; long titles, department names, and badges break safely.
- Image grids change column count, not aspect ratio.
- Dialogs and the image lightbox become full-height/full-width on small screens.
- Bottom navigation includes a text label under every icon.

Verified in headless Chromium at 320, 360, 375, 390, 430, 768, 820, 900, 1024, 1280, 1366, 1440, and 1600px across 11 member routes, admin, public auth, search, and filtered states: **171/171 earlier checks passed** with zero horizontal overflow and 17 real navigation clicks. The final theme sweep added **144/144 checks** across the same range plus 512, 640, and 720px in both themes, with zero overflow. The 26 December 2026 post-upgrade sweep repeated all 13 widths across landing, feed, explore, subjects, post, settings, and `/admin` in both themes: **156/156 route checks and 26/26 admin checks passed**, with zero overflow and zero theme mismatches. Boundary probes at 721, 800, 1080, and 1240px confirmed the rail/tablet/mobile handoffs have no gap. At effective 200% zoom (720, 640, and 512 CSS px), 21/21 earlier reflow checks and 12/12 final checks at 640×450 passed with no horizontal scrolling.

---

## 6. Layout shells

### Marketing / auth shell

The landing page and auth flows use the shared editorial masthead: UIU Cream in light mode (warm charcoal in dark), the wordmark, minimal links with a UIU Orange active underline, and burnt-orange join/sign-in actions. At ≤960px the landing links move into a compact sub-row under the masthead so primary navigation stays available. The auth pages use a split composition: a quiet editorial panel with brand copy beside the form.

### Product shell

`AppLayout` provides:

- Fixed desktop left rail: brand, primary navigation, account context, moderation link when authorized, settings, sign out. The write action is burnt orange; navigation uses a UIU Orange rule, slate contexts, and `accent-soft` active states.
- Compact top bar: UIU Cream masthead (charcoal in dark), search with burnt-orange focus, burnt-orange write/join actions, notifications, avatar.
- Tablet section navigation bar (721–1080px): Home, Explore, Subjects, and Moderation when authorized, with an `accent-soft` active tint and UIU Orange underline.
- Main region with `id="main-content"` and `tabIndex={-1}`, focused after route changes.
- Status banner for pending/rejected/suspended accounts.
- Mobile bottom navigation: Home, Explore, Write, Subjects, Alerts.

The shell is consistent across feed, explore, subjects, post detail, profile, composer, notifications, settings, and admin. The header write action is hidden where the rail (≥1081px) or bottom bar (≤720px) already owns a prominent write action; it remains at tablet widths.

### Reading width

Post bodies and answers use a narrower reading column than admin tables. The feed is wider but cards keep internal padding and generous line height. When the feed aside hides below 1240px, the feed is capped at 780px and centred. Admin uses a two-column overview/queue layout that stacks at 900px.

---

## 7. Components

### Brand and navigation

- **Logo** — full wordmark with UIU orange dot and UIU slate Q tile; compact Q mark; inverse variant.
- **SiteHeader** — UIU masthead with slate community chip, desktop search, burnt-orange create/join actions, unread indicator, avatar menu, and mobile search row. The create button hides at desktop and mobile widths where the rail or bottom bar owns the primary write action. Marketing links use active/hover orange underlines, moving to a compact sub-row below 960px.
- **AppLayout** — navigation rail, tablet section bar, status banner, skip link, mobile navigation; active states share the `accent-soft` / UIU Orange marker language.
- **Avatar** — initials fallback with deterministic tone; circular by convention.

### Buttons and controls

- **Button** — primary (deep ink), accent, secondary/outline, ghost, danger; small/medium sizes; icon support; loading and disabled states.
- **IconButton** — labelled icon-only control with hover/focus backgrounds.
- **Tabs** — underline or segmented variants used for feed sort, profile sections, admin sections. Profile tabs use a named `role="group"` with `aria-pressed`; their panels are named regions.
- **ScrollableTabs** — a tab row with a real chevron button outside the scroll container; the button appears only while tabs remain off screen and scrolls by 70% of the visible width. Used for type, sort, subject, and admin strips; motion respects the reduced-motion preference.
- **Select / Input / Textarea / Field** — visible labels, helper copy, error text with `aria-describedby`, consistent 5 px radius. `Field` merges caller-supplied description IDs with generated hint/error IDs and sets `aria-invalid` when a field has an error. Paired rows that would otherwise misalign can set `hintBelow` so guidance renders under the control.
- **Paired-field rows** — two related controls share a grid row; guidance and errors render below the pair or below the individual control so both controls start at the same vertical position.
- **Checkbox / radio cards** — used for composer post type and report reasons.
- **Pagination** — previous/next and numbered pages, disabled edges.
- **Badge / status pill** — semantic tone, uppercase only for short type labels; page-level classes may allow wrapping for long department names.
- **Appearance control** — a labelled radio group with three native options (Light, Dark, System), a visible checked state, and a polite status sentence such as “System is active — currently showing dark appearance.” It is keyboard-operable and does not require JavaScript-only custom widgets.

### Content

- **PostCard** — author, type, timestamp, subject/session, title, readable excerpt, image preview, tags, action row, trust markers. The title and body link to detail; upvote/comment controls do not trigger navigation. Tags expose labelled list semantics.
- **Feed composer prompt** — a real prompt card (“What would you like to share with the UIU community?”) with one link per post type to `/new?type=…`. It does not emulate a composer; guests and restricted members get sign-in or verification guidance.
- **PostTypeTag** — label + icon + quiet tone.
- **PostTrustMarkers** — accepted answer, faculty verified, unanswered/answered where meaningful. Distinct copy and icons.
- **UpvoteButton** — single toggle; arrow/upvote icon; selected state uses accent fill; accessible label includes count; transient “pop” motion respects reduced motion.
- **ImageGallery** — single large image or multi-image collage; count overlay; thumbnail strip; keyboard-operable lightbox with previous/next/close, focus return, and scroll lock.
- **Markdown** — sanitised Markdown via react-markdown + remark-gfm; raw HTML disabled; styled headings, lists, tables, blockquotes, code, links, and images.
- **AnswerCard** — body, author, accepted/faculty badges, evaluation counts, current verdict, inline evaluation form, acceptance and faculty controls when authorized.
- **CommentList** — compact comments with author and delete action where permitted.

### Feedback and overlays

- **Modal** — portal dialog with backdrop, Escape close, focus trap, labelled title, scroll lock.
- **ConfirmDialog** — destructive confirmation with explicit action label.
- **ReportDialog** — target summary, reason radio group, details field, validation.
- **ToastProvider** — stacked transient status messages with dismiss action, polite live region.
- **Skeletons** — shape-matched loading placeholders for feed cards, post detail, and admin panels.
- **EmptyState / ErrorState** — explanatory copy plus a real next action or retry.
- **Inline notice / banner** — info, warning, success, danger tones for account state and session guidance.
- **EmailDeliveryNote** — queued/retrying/sending/accepted/failed/cancelled status for the registration verification email. It polls only the opaque event created at registration, uses masked recipient text, and never claims inbox placement from relay acceptance.

### Admin

- **Stat cards** with live counts.
- **Queue tables** with status chips, author/reporter identity, notes, and action dialogs.
- **Academic forms** for departments, sessions, and subjects.
- **Content moderation** route opened from a post or report.
- **Audit log** with actor, action, entity, and metadata preview.
- All tables switch to stacked cards or scrollable regions on narrow screens.

---

## 8. Interaction states

Every interactive element is designed for:

- **Default** — readable border/background.
- **Hover** — small tone shift, underline, or shadow; never layout shift.
- **Focus-visible** — 2px accent outline with 3px offset.
- **Pressed/selected** — deeper tone or filled state; upvote state is explicit.
- **Disabled** — muted but still readable; `cursor: not-allowed`; explanation nearby where needed.
- **Loading** — spinner or skeleton; buttons disable during submission.
- **Error** — field-level message plus a form-level summary when appropriate. The composer reveals every invalid field in one submit, focuses the first invalid control, and uses field-specific copy.
- **Success** — toast or inline confirmation; destructive success also updates the view.

Motion uses `160ms` with `cubic-bezier(0.22, 0.61, 0.36, 1)`. Only menus, dialogs, toasts, upvote feedback, and upload progress animate. `prefers-reduced-motion: reduce` disables smooth scrolling and long transitions.

---

## 9. Accessibility

- Semantic landmarks: header, nav, main, complementary where relevant.
- Skip link to `#main-content`.
- One `h1` per page and a logical heading order.
- Route changes move focus to the main region.
- All icon-only controls have accessible names.
- Dialogs trap focus, close on Escape, and restore focus to the trigger.
- Form labels are explicit; hints and errors are merged into `aria-describedby`, and invalid controls set `aria-invalid`.
- Upvote is a pressed-state toggle with a descriptive label.
- Images require/display alt text; decorative icons use `aria-hidden`.
- Colour is never the only signal; text and icons accompany tone.
- Contrast meets WCAG AA for normal text and controls.
- Long-form text is resizable and wraps without clipping.
- Keyboard users can operate navigation, composer, image viewer, report flow, and admin dialogs.
- Motion respects the user's system preference.
- Automated axe-core coverage: the 26 December 2026 sweep with axe-core 4.14.1 ran **50 scans** across landing, feed, explore, subjects, post, settings (at 320/390/768/1440), and `/admin` (at 1440) in light and dark — **0 violations, 0 nodes**. Earlier axe-core 4.10.2 passes covered 32 route/viewport combinations plus **44 theme scans** at 1440/390, also clean; their only remaining “incomplete” items were native select background images axe cannot compute. Select text contrast is 5.80:1 light / 6.90:1 dark, and every rendered text pair meets WCAG AA.
- Visible names match accessible names: the Logo's decorative dot is rendered through CSS `.dot::before` so the wordmark and accessible name both read “Qonnect”; author links use a 24px minimum target height while preserving name truncation.
- At effective 200% zoom, all content reflows without clipping or horizontal scrolling.
- Reduced-motion checks pass in both themes (8/8), with no long transitions or animations.

---

## 10. Content and formatting rules

- Dates use relative time for recent activity and absolute dates where precision matters.
- Counts are labelled: “3 comments”, “0 answers”, “2 community upvotes”.
- Post titles are sentence case; tags are lowercase.
- Academic context appears as `Subject code · Subject name` plus session when available.
- Empty engagement is stated honestly; no invented activity.
- Images use meaningful alt text from the uploader; a generic subject fallback is allowed, but the composer asks for a description.
- Markdown is supported for explanations; raw HTML is never rendered.
- Bangla content is not transliterated or forced into a Latin font.

---

## 11. Component file map

```text
apps/web/src/
├── styles/tokens.css        Light/dark semantic tokens, type, space, radius, shadow
├── styles/global.css        Reset, prose, focus, skip link, reduced motion
├── theme/
│   ├── ThemeContext.tsx     Single source of truth, persistence, System resolution
│   └── ThemeSelector.tsx    Accessible three-option Appearance control
├── components/
│   ├── ui.tsx               Button, inputs, tabs, badges, avatars, states
│   ├── PostCard.tsx         Feed card and engagement row
│   ├── PostTypeTag.tsx      Four post-type treatments
│   ├── UpvoteButton.tsx     Toggle control
│   ├── ImageGallery.tsx     Collage and lightbox
│   ├── Markdown.tsx         Safe long-form renderer
│   ├── Modal.tsx            Accessible dialog primitive
│   ├── ConfirmDialog.tsx    Destructive confirmation
│   ├── ReportDialog.tsx     Report workflow
│   ├── ToastProvider.tsx    Global transient feedback
│   ├── SiteHeader.tsx       Search and account actions
│   ├── ScrollableTabs.tsx   Tab strip with a real overflow chevron
│   ├── EmailDeliveryNote.tsx  Queued/retry/accepted delivery state
│   └── Pagination.tsx       Feed pagination
├── lib/useScrollEdges.ts    Hidden-overflow detection for tab strips
├── layout/AppLayout.tsx     Desktop rail, tablet section bar, mobile nav, account banner
└── pages/                   Route-level compositions and CSS Modules
```

No component library or CSS framework is used. Reusable primitives live in `ui.tsx`; page-specific composition stays in its page module.
