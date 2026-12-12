# Pages design system

How the Pages mobile app looks and why, the principles every screen follows,
and a ready-to-use prompt for redesigning the desktop (tablet-landscape and
laptop) interface to the same standard without changing what it does.

- **Source of truth for the look:** the phone UI in `components/mobile/`, the
  shared sheets in `components/shared/` (`BookActionSheet`, `VideoActionSheet`,
  `SynopsisModal`, …) and the tokens in `assets/css/main.css`.
- **What this document is used to fix:** the landscape UI in
  `components/tablet/` (`Sidebar`, `HomeDesktop`, `BooksDesktop`,
  `SeriesDesktop`, `PlaylistsDesktop`, `FavouritesDesktop`, `ProfileDesktop`,
  `SettingsDesktop`), `components/shared/PlayingBar.vue`, and the shared desktop
  forms and lists (`AddBookComp`, `EditBookComp`, `BookGroupDetail`,
  `LibraryBookCard`, `LibraryControlsRow`, `SeriesCollageCard`,
  `SettingsStoragePanel`, `ProfilePage`, `pages/settings.vue`). The laptop app
  (`../pages_laptop`) is generated from these files by
  `npm run sync:pages`, so redesign here and then sync.

---

## 1. The idea in one paragraph

Pages is a quiet, private library. The books are the only colourful thing on
screen; everything else steps back. The mobile app gets there by borrowing
Apple's grammar almost literally: grouped inset lists with uppercase captions,
iOS-sized switches, a grey segmented control, bottom sheets with a grabber,
a round filled back button, a floating translucent tab bar, blurred cover art
behind detail headers, one accent colour used sparingly, one regular text
weight, and generous touch targets. Hierarchy comes from size, position,
spacing and grouping, never from boldness, gradients, borders on everything, or
decoration. The desktop UI must feel like the Mac version of that same app,
the way Apple Books or Music on the Mac relates to its iPhone version: same
materials, same restraint, adapted to a pointer, a keyboard and a wide window.

---

## 2. Inventory of the mobile design

Everything here is already implemented. Use these exact values; do not invent
parallel ones.

### 2.1 Typography

| Role | Family | Size | Weight | Notes |
|---|---|---|---|---|
| UI text (mobile) | `--mobile-font-family`: General Sans → DM Sans → system-ui/-apple-system | — | **400** | General Sans is a bundled variable font (200–700) |
| UI text (body default) | DM Sans → system stack | — | **400** | `body` in `main.css` |
| Reader text | Literata (variable 200–900) | user-set, default 17px | user-set | `--mr-font-*` variables |
| Screen title | — | `--mobile-title-size` 20px | 400 | |
| Section title | — | `--mobile-section-title-size` 18px | 400 | "Recently Added", "Series" |
| Body | — | `--mobile-body-size` 16px | 400 | |
| Secondary | — | `--mobile-subtext-size` 14px | 400 | authors, "See all" |
| Caption | — | `--mobile-caption-size` 12px | 400 | tab labels, meta |
| Tiny | — | `--mobile-tiny-size` 11px | 400 | |
| Settings row label | — | `--settings-label-size` 17px | 400 | the iOS body size |
| Settings section header | — | `--settings-header-size` 13.5px | 400, uppercase, `letter-spacing: .02em`, muted | sits *outside* the card |
| Nav bar title | — | 18px | 400, `letter-spacing: -0.01em` | centred, ellipsised |
| Sheet title | — | 17px | 400 | centred |
| Book detail title | — | ~2.5rem | 400 | the only "large title" |

Rules that are enforced in code:

- **Everything is weight 400.** `main.css` sets `font-weight: 400 !important`
  on headings, `p`, `span`, `div`, `button`, `strong`, `b`, inputs. Emphasis is
  made with size, colour (primary vs muted) and position. The two deliberate
  exceptions: the "Pages" wordmark (700, accent colour, `-0.045em` tracking)
  and sheet titles that run half a step heavier (450).
- **Tight negative tracking only on large text** (`-0.01em` to `-0.045em`).
  Small text is never letter-spaced out, except the uppercase grouped-list
  header (`.02em`).
- Text that does not fit is truncated with an ellipsis on one line (titles,
  rows) or clamped to two lines (book titles in sheets). Nothing wraps into a
  ragged third line inside a control.

### 2.2 Colour and materials

**Canvas.** Light: pure white app background (`--color-background-app:
#ffffff`). Dark: `#121212` (charcoal, "Muted") or true black (`#000`, "Dark").
A muted lavender-grey light canvas (`#dfe0eb`) exists only as a user option.

**Grouped surfaces.** Settings and lists sit on `--color-settings-group`
(`#f1f1f4` light, `#1e1e1e` dark) with **no border and no shadow**: a filled
rounded card on the canvas, exactly like iOS inset grouped tables. Sheets use
Apple's system grouped colours directly: `#f2f2f7` / `#1c1c1e` background,
`#ffffff` / `#2c2c2e` tiles, separators `rgba(60,60,67,.14–.16)` /
`rgba(84,84,88,.55–.6)`, muted text `#8a8a8e` / `#98989f`, destructive
`#ff3b30` / `#ff453a`.

**System fills.** Neutral control backgrounds use Apple's fill colour
`rgba(118,118,128,.12)` (dark `.24–.26`): the round back button
(`--settings-back-surface`), the segmented-control track (`--segmented-track`),
sheet close buttons.

**Text.** Primary `#0f172a` / `#f5f5f7`, secondary `#334155` / `#e5e5ea`,
muted `#64748b` / `#a1a1a6`, subtle `#94a3b8` / `#8e8e93`. Dark mode uses the
Apple label greys.

**Accent.** One accent at a time, user-chosen from ten
(`purple` default `#8a2be2`, `pastel-purple`, `pastel-blue`, `pastel-pink`,
`pastel-yellow`, `burgundy`, `sage`, `green`, `pastel-green`, `mono` = Black &
White). Always referenced through variables: `--color-brand-primary` and its
derived `-soft`, `-faint` (10%), `-muted` (25%). Sub-accents
(`--color-nav-accent`, `--color-highlight-base`, `--color-book-progress`,
`--color-switch-on`, `--color-streak`) default to the accent and can be changed
individually. **The accent marks what is selected, active or primary — and
nothing else.** It is never decoration.

**Translucency and blur.** Used for things that float over content: the
floating tab bar (`backdrop-filter: blur(var(--nav-blur))`, optional "frosted"
material with an inner top highlight), and the blurred, saturated cover art
behind a book's detail header (`filter: blur(28px) saturate(1.25)` with a
scrim). Never on static cards.

**Shadows.** Almost none. `--shadow-card-subtle` and `--shadow-card-hover` are
`none`. Shadows exist only where something physically floats: book covers
(`--shadow-cover`), the floating tab bar, sheets (`0 -12px 36px
rgba(0,0,0,.18)`), modals (`--shadow-modal`), toasts, the segmented thumb
(`0 3px 8px rgba(0,0,0,.12), 0 3px 1px rgba(0,0,0,.04)`).

**Gradients.** Only as scrims over imagery (`--gradient-cover-action-overlay`,
`--gradient-image-card-overlay`) and the frosted-glass sheen. Brand gradients
(`--gradient-brand-primary`, genre gradients) are legacy: do not add new uses.

### 2.3 Shape

| Element | Radius |
|---|---|
| Grouped list / settings card | `--settings-radius` 16px |
| Panels | `--mobile-panel-radius` 16px |
| Cards (continue reading, series) | `--mobile-card-radius` 20px |
| Search field, primary pill controls | `--mobile-control-radius` 24px / `999px` |
| Bottom sheet top corners | 20–22px |
| Book cover | 5–8px (covers stay nearly square-cornered, like real books) |
| Back button, avatar, close button, play button | 50% |
| Tab bar | 999px (capsule) |
| Grabber | 36 × 5px, 999px |

Concentric radii: a control inside a card has a smaller radius than the card.
Capsules (999px) are for actions and floating bars; rounded rectangles for
containers.

### 2.4 Space and size

- Touch target **44px minimum** (`--mobile-touch-target`). Icons 24px
  (`--mobile-icon-size`), active tab icon 28px, list icons 44px.
- Page gutter 10px on content pages, **20px on settings pages**
  (`--settings-gutter`); row inset 18px.
- Settings rows: min 64px tall, 20px vertical padding; **74px when the row has
  a switch** (`--settings-switch-row-min`).
- Section rhythm: 20px between home sections (`--mobile-section-gap`), 38px
  between settings groups (`--settings-section-gap`), header 9px above its card.
- Separators are 1px, inset to start at the label (past the icon), and run to
  the card's trailing edge — never full-bleed, never above the first row.

### 2.5 Navigation

- **Tab roots** (Home, Books, Series, Favourites/Playlists, Profile) have a
  **floating capsule tab bar** at the bottom (`MobileBottomNav`): 72px tall,
  12px from the edges, translucent, blurred, with a sliding pill behind the
  selected tab (`--color-nav-indicator`, spring curve
  `cubic-bezier(0.22, 1, 0.36, 1)`, 620ms). The selected tab takes the nav
  accent; others are muted. Variants (standard full-width bar, compact, titles
  hidden, avatar tab) are user preferences.
- **Top of tab roots** (`MobileTopNav`): the canvas colour, no border. Left:
  the wordmark/logo or an avatar greeting; right: the streak pill and a single
  menu button. No toolbar clutter.
- **Pushed pages** (`MobileSettingsNav`): a three-column bar — a **round filled
  back button** (38px, system fill, scales to .94 when pressed) on the left, a
  centred 18px title, and page actions opposite the back button (an invisible
  mirror keeps the title optically centred when there are none).
- **Detail pages** run blurred cover art up behind the nav bar.
- One primary path per screen. Secondary actions live in a "More" (⋯) button
  that opens a sheet.

### 2.6 Lists and settings

The single most Apple-like thing in the app, and the template for every
preference, account, storage or "about" screen:

- Inset grouped cards on the canvas, no border, no shadow, 16px radius.
- An uppercase muted caption above each group, aligned with the row text.
- Rows: label left (17px, primary, one line, ellipsised); current value right in
  muted text ("System", "Narrator Orb"); optional chevron; or a switch.
- Row icons and chevrons are **off by default** (developer toggles bring them
  back) — the plain list is the intended look.
- Pressed row: `--color-surface-hover` fill. No hover lift, no outline.
- Explanatory text sits *under* the group as a muted footnote, not inside rows.
- Destructive actions are their own group, in the destructive red, at the end.

### 2.7 Controls

- **Switch:** iOS size, 51 × 31px track, 27px knob; on = `--color-switch-on`.
- **Segmented control:** grey track `rgba(118,118,128,.12)`, the chosen segment
  is a raised white thumb (dark: `#636366`) with the segmented shadow. Used for
  Grid/List, Read/Listen, theme pickers. Declared globally in `main.css`.
- **Primary button:** filled capsule, accent background, white label, ≥50px
  tall on mobile, one per screen ("Start Reading").
- **Secondary button:** system-fill capsule (`rgba(118,118,128,.12)`) with
  primary text ("Listen").
- **Text button:** accent text, no background ("See all").
- **Search field:** a filled capsule a shade darker than the canvas, no border,
  no shadow, magnifier inside; animated placeholder words.
- **Sliders:** thin track, round thumb (`ReaderSlider`).
- **Close (×):** 30px round system-fill button, top right of sheets.

### 2.8 Sheets, menus and modals

- **Bottom sheets** (`BookActionSheet`, `ReaderDisplaySheet`): system grouped
  background, 20–22px top radius, a 36 × 5px grabber, draggable, a centred 17px
  title with a round close button, content as grouped tiles. Backdrop
  `rgba(0,0,0,.3)`. Max width 640px so it does not stretch on tablets.
- **Header inside a sheet:** small cover (44 × 66px, 6px radius), title (2-line
  clamp) and author.
- **Alerts** are centred cards with the question as the title, a one-line
  consequence, and stacked or side-by-side capsule buttons; the destructive
  one is red text, cancel is bold-free and default.
- Toasts float at the bottom with `--shadow-toast`.

### 2.9 Books, covers and cards

- The cover is the hero. Real cover art at the book's own aspect ratio, 5–8px
  radius, a soft drop shadow (`--shadow-cover`). Missing covers get a generated
  placeholder in the accent family with the initial and title.
- **Continue Reading:** one card only, the current book, with progress and
  Listen/Read capsules over a dark image-scrim.
- **Recently Added:** three books in a fixed row.
- **Series:** full-width cards with a blurred collage of member covers behind a
  dark scrim, series name and count in white.
- Progress is a thin capsule bar in `--color-book-progress`.

### 2.10 Book detail

A centred hero: blurred, saturated cover art filling the top behind the nav,
the cover floating in the middle, a large regular-weight title, the author in
muted text, then one primary capsule ("Start Reading") with a secondary system
capsule ("Listen") beside it. Below: the blurb, chapters as horizontally
scrolling tiles ("1 of 3"), then an information list in the grouped-list style.
Per-book accent (`bookDetailAccent`) can tint the page.

### 2.11 Reader and Listen

- The reader is **chrome-less by default**: full-bleed page, controls appear on
  a tap and hide again. Top: back, a Read/Listen segmented control, ⋯. Bottom:
  a capsule page dock ("Page 1 / 3") and a round play button.
- Typography is the user's (Literata default, margins, spacing, alignment,
  themes Paper/Sepia/Dark, brightness). Line length is capped at ~38 font-sizes.
- **Listen** is an immersive "Now Playing": the cover or the animated **Narrator
  Orb**, blurred cover colours behind everything, title and author centred,
  a thin scrubber, speed on the left, ±10s skip and a large round play/pause in
  the middle, voice picker on the right — Apple Music's Now Playing layout.
- Text selection opens a compact floating menu (`ReaderSelectionMenu`), notes
  open in a sheet (`ReaderNoteEditor`).

### 2.12 Motion

- Springy ease-out for things that move: `cubic-bezier(0.22, 1, 0.36, 1)` (tab
  pill 620ms, sheets 300ms, sidebar width 300ms).
- Short ease for state: 120–200ms colour/background changes; pressed controls
  scale to 0.94.
- Pop-in for small dialogs: `cubic-bezier(0.2, 1.2, 0.4, 1)` 240ms.
- Placeholder words cross-fade with a 6px blur and 5px rise.
- Motion always explains where something came from or went. No decorative
  looping animation except loaders and the narrator orb.
- Project rule: there are **no reduced-motion branches** (removed on purpose
  for a uniform experience) — keep animations short instead.

### 2.13 Icons, imagery, empty and loading states

- Remix Icon, **line** variants for UI, the filled variant for a selected tab
  or an "on" state. One icon per meaning across the app.
- Empty states are a single illustration, one sentence title, one line of
  explanation, at most one button (`EmptyState`).
- Loading uses skeletons shaped like the real layout (`MobileSkeleton`,
  `SkeletonLoader`) in `--color-skeleton-*`, never spinners on whole pages.

### 2.14 Dark mode

Every token has a dark value; dark is not an inverted light. Grouped surfaces
lift (`#1e1e1e`/`#1c1c1e` on `#121212`/`#000`), separators become
`#38383a`, shadows grow darker and larger, accents brighten
(`#a855f7`). Images keep their colours; scrims get darker.

---

## 3. Design principles

These are Apple's Human Interface Guidelines as they apply to Pages. Each has
a concrete rule. A screen that breaks a rule is wrong even if it "looks nice".

1. **Deference — content first.** Covers, text and the narrator are the
   content. Chrome uses neutral fills and the canvas colour.
   *Rule:* no decorative colour blocks, icon tiles, gradients or illustrations
   competing with covers. If removing an element loses no information, remove
   it.

2. **Clarity — one obvious thing per screen.** Each screen has one primary
   action in the accent, presented once.
   *Rule:* at most one filled accent button visible per screen region; other
   actions are secondary capsules, text buttons, or live in the ⋯ menu.

3. **Hierarchy through type, space and grouping — not weight.** Regular weight
   everywhere; size and muted colour make the hierarchy.
   *Rule:* never use bold (600/700) for UI text; never add borders to separate
   things that spacing or grouping already separates.

4. **Depth means something.** Layers (sheets, popovers, floating bars, covers)
   cast shadows and may blur what is behind them; flat things are flat.
   *Rule:* no shadows on cards, rows, stat tiles or buttons; no hover lifts
   (`translateY(-n)`) on flat content.

5. **Consistency with the platform.** Use the platform's known patterns before
   inventing: grouped lists, segmented controls, switches, sheets, popovers,
   source-list sidebars, toolbars, context menus.
   *Rule:* if Apple Books, Music, Notes, Settings or Finder solves the same
   problem, solve it the same way.

6. **Restraint with colour.** One accent, used for selection, primary action,
   progress and links. Semantic colours (red, green, amber) only for meaning.
   *Rule:* no multi-coloured icon chips, no colour-coded metric tiles.

7. **Direct manipulation and feedback.** Everything you can act on responds:
   pressed states, hover fills on the desktop, focus rings for keyboards,
   drag where it makes sense.
   *Rule:* every interactive element has hover, pressed and focus-visible
   states, and they use system fills, not outlines or glows.

8. **Plain language.** Titles are nouns ("Books"), buttons are verbs ("Add
   Book"), explanations are one short sentence. No marketing eyebrows
   ("YOUR SPACE"), no exclamation marks, no jargon.

9. **Respect the reader.** Privacy, calm, no nagging, no dark patterns. The app
   never shouts: no badges for their own sake, no pulsing CTAs.

10. **Adapt, don't shrink or stretch.** A layout designed for a phone is not
    scaled up; a desktop layout adds a sidebar, columns and an inspector where
    width allows, and keeps line lengths and card sizes readable.

---

## 4. Translating the mobile design to the desktop

The desktop UI should be the **Mac** version of the iPhone app. Map each
pattern like this:

| Mobile (iOS pattern) | Desktop (macOS pattern) |
|---|---|
| Floating tab bar | **Source-list sidebar**: translucent/canvas-coloured, no border-heavy chrome, rows 28–32px with a line icon and 13–14px regular label, selection = rounded accent-soft fill (or accent fill with white text) inset 8–10px from the edges. Sections with small uppercase muted headers if grouped ("Library", "Collections"). Collapsible. |
| Top nav with greeting/menu | **Unified toolbar** at the top of the content: page title (large title that collapses on scroll, or a 20–22px regular title), search field on the trailing side, page actions as icon buttons or one primary capsule. No separate decorative header bands. |
| Round back button | A chevron back button in the toolbar (same system fill, 28–32px), plus the browser/OS back and `⌘[`. |
| Bottom sheet | **Sheet attached to the window** (centred modal card, 12–16px radius, `--shadow-modal`) for tasks; **popover** anchored to its button for pickers and short option lists; **context menu** on right-click for row actions. Max width ~560–640px. |
| ⋯ More button → action sheet | ⋯ button → popover menu, **and** the same items on right-click. |
| Inset grouped list | The same grouped list, centred in a readable column (max ~680–720px) or in a two-pane settings window (category list left, grouped list right). Rows can be 44–52px tall on desktop; labels 14–15px. |
| Switch | Same switch, 38 × 22px on desktop (or keep 51 × 31 if touch tablets share the layout) |
| Segmented control | Same, 28–32px tall |
| Primary capsule button | Same accent capsule, 32–36px tall, 13–14px label |
| Pressed state (scale .94) | Hover = system fill, pressed = slightly darker fill, keyboard focus = 3px `--shadow-focus-ring` |
| Tap-to-show reader chrome | Same, plus mouse-move to reveal, `Esc` to hide, arrow/space/PageUp/PageDown to turn pages (implemented) |
| Now Playing sheet (Listen) | Same full-window Listen screen; mini player = the **playing bar**, styled like the Music app's player: centred transport, cover + title on the left, volume/speed/voice on the right, translucent canvas background, no heavy shadow. |
| Book grid | Adaptive grid of covers (`repeat(auto-fill, minmax(140–180px, 1fr))`), title and author under the cover in 13–14px regular, no card box around each book. |
| Table/list view | A Finder/Music style list: 1px inset separators, alternating nothing, hover fill, a small cover thumbnail, columns aligned, sortable headers in small muted text (not uppercase-tracked eyebrows). |
| Hero (book detail) | Same blurred-cover hero, but **two columns** on wide windows: cover on the left (fixed width ~240–300px), title/author/actions/blurb on the right; chapters and information below. |

Desktop-only requirements:

- **Pointer:** hover states on every interactive thing; `cursor: pointer` only
  on links and buttons; tooltips (`title`) on icon-only buttons.
- **Keyboard:** visible focus ring on everything (`:focus-visible` with
  `--shadow-focus-ring`), logical tab order, `Enter`/`Space` activate,
  `Esc` closes sheets/popovers, `/` or `⌘F` focuses search, arrow keys move in
  grids and lists where practical.
- **Window sizes:** must look intentional from **1024 × 640 to 2560 × 1440**.
  Content max-width ~1200–1400px, centred, with comfortable side gutters;
  sidebar fixed 220–250px (collapsible to icons ~64–76px).
- **Density:** desktop rows and controls are smaller than touch (32–36px
  controls, 13–15px text) but spacing stays generous. Never cram.
- **Scrolling:** the sidebar and playing bar stay put; only content scrolls.
  Scrollbars are thin/overlay-style, as the app already hides them on root
  pages.

---

## 5. Audit: what the current desktop UI does that breaks these principles

Found in the landscape components today. This is the "destroy" list.

| Where | What breaks | Principle |
|---|---|---|
| `tablet/BooksDesktop.vue` | Four **metric cards** (Total / Unread / Reading / Read) with coloured icon tiles above the list — a dashboard, not a library; duplicates the status filter | 1, 6 |
| `tablet/BooksDesktop.vue` | ~16 `box-shadow`s, 6 gradients, 4 hover lifts (`translateY(-4px)`), `font-weight: 700` buttons, uppercase tracked labels, a dashed border | 3, 4 |
| `tablet/BooksDesktop.vue` | Status chips styled differently from the global segmented control; "View toggle (Grid / Table) — same styling as status chips" | 5 |
| `pages/settings.vue` (landscape shell) | Marketing eyebrow **"YOUR SPACE"** (uppercase, accent, `.13em` tracking, 700), a 2–3rem "Settings" headline and a tagline; "EXPLORE" label; directory selection uses a solid accent block plus a check mark (double selection signal) | 2, 3, 8 |
| `tablet/SettingsDesktop.vue` | Shadows, hover lifts, uppercase, bold, dashed border — a different settings language from the iOS grouped lists the phone uses for the same settings | 3, 4, 5 |
| `tablet/Sidebar.vue` | Loads **a second, older Remix Icon from a CDN** (`remixicon@2.5.0` `<link>` inside the template) on top of the bundled one; a solid accent **pill that slides on hover** to whatever the pointer is over, so selection and hover look the same | 5, 7 |
| `tablet/HomeDesktop.vue` | "Pages" wordmark repeated in the content header while the sidebar already shows it; gradients and shadows on cards | 1, 4 |
| `shared/AddBookComp.vue` | "Auto-fill Details" callout box with an accent border, a dashed drop zone, 9 shadows, hover lifts, uppercase label; the form is a web form, not a grouped list | 3, 4, 5 |
| `shared/SeriesCollageCard.vue`, `tablet/PlaylistsDesktop.vue`, `tablet/SeriesDesktop.vue`, `tablet/FavouritesDesktop.vue` | Hover lifts and extra shadows on flat cards | 4 |
| `shared/LibraryControlsRow.vue` | Uppercase tracked labels, bold, shadow | 3 |
| `tablet/ProfileDesktop.vue` | Gradients behind profile content | 1, 6 |
| `shared/PlayingBar.vue` | 90px opaque bar with a top border and bold text; heavier than the Music-style mini player it should be | 1, 3 |
| `shared/SettingsStoragePanel.vue` (landscape storage page) | A "Storage" card with icon tile and stat boxes visually overlapping the Backup row above it | 3, 4 |
| Everywhere in desktop CSS | Hard-coded colours and radii instead of the tokens in `main.css`; inconsistent radii (9, 10, 13, 14, 16, 20px side by side) | 5 |

Already right on desktop and to keep: the reader and Listen screens (they use
`ReaderMobile` in landscape), the book detail page (`BookDetailMobile` via
`BookDetailTabletPortrait`), the preferences screens (`PreferencesMobile` and
its children), the global segmented control and switch, the toast, sheets.

---

## 6. Guardrails: what the redesign must not change

**Function is frozen.** The redesign changes presentation only.

- Same routes, same data, same composables, same store calls, same emitted
  events, same props in and out of shared components, same feature set.
  Every button, menu item, filter, sort, toggle, shortcut and empty/error state
  that exists today still exists and does the same thing.
- Do not edit composables, `server/`, `utils/` or storage logic to make a
  design work. If a design seems to need new data, it is the wrong design.
- Never rename data identifiers: `bookish` storage keys, IndexedDB names,
  setting keys, the app id.
- Removing a *visual* element (a metric card, an eyebrow, a duplicate logo) is
  allowed only if the information or action it offered stays reachable
  elsewhere in the same screen (e.g. counts move into the status segmented
  control labels or a muted subtitle like "128 books · 6 reading").
- Keep accessibility: labels, `aria-*`, roles, keyboard handling; add focus
  styles where missing.

**Project constraints (enforced by tests or past incidents):**

- `font-weight` stays 400 globally (see `main.css`). Use size and colour.
- **No `mix-blend-mode`** anywhere (it caused rendering hangs).
- **No `prefers-reduced-motion` branches** (removed on purpose).
- Use tokens from `assets/css/main.css`; add a token there if one is genuinely
  missing rather than hard-coding a colour. Every new colour needs a dark
  value.
- Mobile files must not mention "desktop" (`tests/mobileDesktopPurity.test.js`)
  and the class-marker lists in the responsive tests must be updated if you add
  or remove controls (`tests/responsiveComponentSplit.test.js`,
  `tests/settingsPages.test.js`, `tests/uxBatch*.test.js`,
  `tests/mobileUxBatch.test.js`). Phone and tablet-portrait UI must be
  pixel-identical after the redesign.
- Accent options must all work, including **Black & White (`mono`)**, where the
  accent is black/white and text on the accent must flip.
- After changing Pages: `npx vitest run`, `npm run build`, `npm run cap:sync`,
  `graphify update .`, then in `../pages_laptop` `npm run sync:pages` and
  `npx vitest run`.

---

## 7. The redesign prompt

Copy everything inside the block into a new Claude session opened in
`C:\Users\jerem\GitHub\Pages`.

````text
You are redesigning the DESKTOP interface of Pages (a Nuxt 4 + Vue 3 reading and
listening app) so it follows Apple's design language as faithfully as the
phone app already does. You are a senior product designer and front-end
engineer with deep knowledge of Apple's Human Interface Guidelines for macOS
and iPadOS, and of Apple Books, Music, Notes, Finder and System Settings.

READ FIRST, IN FULL, BEFORE TOUCHING ANYTHING:
1. design.md in the repository root — the design system, principles, the
   mobile→desktop mapping (section 4), the audit of violations (section 5) and
   the guardrails (section 6). It is the specification. Where this prompt and
   design.md disagree, design.md wins.
2. assets/css/main.css — every token you are allowed to use.
3. The phone UI you are matching: components/mobile/MobileBottomNav.vue,
   MobileTopNav.vue, MobileSettingsNav.vue, SettingsMobile.vue,
   PreferencesMobile.vue, HomeMobile.vue, BooksMobile.vue, BookDetailMobile.vue,
   ReaderDisplaySheet.vue, and components/shared/BookActionSheet.vue.
4. How the desktop is chosen: components/shared/ResponsiveViewSwitch.vue,
   composables/useDeviceArchitecture.js, layouts/default.vue. The desktop UI is
   the `#tabletLandscape` branch. Phone (`#phone`) and tablet portrait
   (`#tabletPortrait`) must not change by a single pixel.

SCOPE — the files you redesign (the "desktop surface"):
- components/tablet/*.vue (Sidebar, HomeDesktop, BooksDesktop, SeriesDesktop,
  PlaylistsDesktop, FavouritesDesktop, ProfileDesktop, SettingsDesktop)
- components/shared/PlayingBar.vue
- the landscape branches/shells in layouts/default.vue, layouts/reader.vue,
  pages/settings.vue
- shared components rendered ONLY by the landscape branch (verify by tracing
  imports from the #tabletLandscape slots): AddBookComp, EditBookComp,
  BookGroupDetail, LibraryBookCard (desktop variants only), LibraryControlsRow,
  SeriesCollageCard, SettingsStoragePanel, ProfilePage, HomeSkeleton,
  SkeletonLoader, EmptyState usage on desktop.
If a shared component is also used by the phone or portrait UI, scope your
changes to the landscape context (a prop or a class set by the landscape
parent) so the phone stays identical.

THE MISSION:
Dismantle every part of the desktop UI that contradicts Apple's design
language and rebuild it so it reads as the Mac version of the Pages iPhone
app — same materials, same restraint, adapted to a pointer, a keyboard and
wide windows. Be ruthless about LOOK and gentle about BEHAVIOUR:
- DESTROY (presentation only): dashboard-style metric cards, coloured icon
  tiles, marketing eyebrows and taglines ("YOUR SPACE", "EXPLORE", "Shape how
  Pages…"), duplicate logos/wordmarks, decorative gradients, shadows on flat
  content, hover lifts (translateY), bold UI text, uppercase-tracked labels
  that are not grouped-list headers, dashed boxes, accent-bordered callouts,
  double selection signals (filled block + check mark), a hover pill that
  imitates selection, CDN-loaded duplicate icon fonts, hard-coded colours and
  one-off radii, bordered boxes around every group, web-form styling where a
  grouped list belongs.
- RECREATE with: a macOS source-list sidebar; a clean toolbar/title area per
  page with search on the trailing side; inset grouped lists for every
  settings/info/form screen; the global segmented control for every
  mode/filter switch; iOS/macOS switches; capsule buttons (one accent primary
  per region, system-fill secondaries, text buttons); popovers and context
  menus for ⋯ actions; window-attached sheets for tasks; cover-first grids
  without card boxes; Finder/Music-style list views; a Music-style mini player;
  two-column hero on the book detail page at wide widths; hover, pressed and
  focus-visible states on everything interactive.

ABSOLUTE RULES (breaking any of these is a failed task):
1. FUNCTION IS FROZEN. Same routes, data, composables, store calls, props,
   emits, events, keyboard shortcuts, menu items, filters, sorts, toggles,
   empty/error/loading states. Do not edit composables/, server/, utils/,
   plugins/, middleware/ or storage code. If information or an action lives in
   an element you remove, re-home it on the same screen (e.g. book counts
   become the labels of the status segmented control: "All 128 · Unread 90 ·
   Reading 6 · Read 32"). Before deleting any template element, list what it
   does and where that goes.
2. Phone and tablet-portrait rendering must be unchanged. Do not edit
   components/mobile/* or components/tablet/portrait/* unless a change is
   strictly scoped to the landscape context, and never write the word
   "desktop" into a mobile file (tests/mobileDesktopPurity.test.js).
3. Weight 400 everywhere (main.css enforces it). Hierarchy = size, colour,
   spacing, grouping.
4. No mix-blend-mode. No prefers-reduced-motion branches. No new fonts. No
   new dependencies. No CDN assets.
5. Only tokens from assets/css/main.css. If a token is missing, add it to
   main.css with BOTH a light and a dark value. Every accent option must work,
   including Black & White (`mono`) and the user's sub-accents (nav accent,
   highlight, progress, switch, streak).
6. Light (white and Muted) and dark (charcoal and true black) must all look
   intentional.
7. Never rename data identifiers (bookish storage keys, setting keys, DB
   names, app id).

HOW TO WORK:
Phase 0 — Inventory. For each file in scope, write down (in your notes, not a
file): every interactive element and what it calls, every piece of
information shown, and every design.md section-5 violation in it. This is
your contract for "function unchanged".

Phase 1 — Foundations. In main.css add the desktop tokens you need (e.g.
--desktop-sidebar-row-height, --desktop-control-height,
--desktop-content-max, --desktop-toolbar-height, desktop type scale 13/14/15/
17/20/28px) — mapped from the mobile tokens, light and dark. Remove nothing
that the phone uses.

Phase 2 — Shell. Sidebar (source list: canvas or translucent background,
line icons, 13–14px labels, accent-soft or accent selection inset from the
edges, quiet hover fill distinct from selection, collapsible, no CDN link),
layouts/default.vue content area (max-width, gutters, independent scroll),
PlayingBar (Music-style mini player: lighter, translucent canvas background,
cover + title left, transport centred, speed/voice/volume right, thin
scrubber, no heavy border or bold).

Phase 3 — Library screens. Home, Books (grid + list, status segmented control
with counts, filter/sort in a popover, ⋯ actions as popover + right-click
context menu), Series, Playlists, Favourites, Authors, group details
(BookGroupDetail), Profile.

Phase 4 — Forms and settings. Add Book and Edit Book become grouped lists
(cover well on the left at wide widths, fields as grouped rows on the right,
"Fetch details" as a secondary capsule, one primary "Add Book"). Settings
becomes a two-pane System-Settings layout: category source list left, the
existing grouped-list pages right, the same rows and values the phone shows,
no eyebrow/tagline header. Storage, Backup, About, Privacy, Hidden books,
Theme follow the grouped-list template.

Phase 5 — Polish. Hover/pressed/focus-visible everywhere; tooltips on
icon-only buttons; Esc closes popovers/sheets; visible keyboard focus order;
consistent radii (16 containers, capsule controls, 5–8 covers); check
1024×640, 1280×800, 1440×900, 1920×1080, 2560×1440 in light, Muted, dark
charcoal and true black, with the purple, pastel-yellow and Black & White
accents.

VERIFY (required before you say you are done):
- `npx vitest run` passes. Update only class-marker/string assertions that
  exist to describe desktop markup you intentionally changed; never weaken a
  test that guards behaviour, and never touch tests about the phone UI.
- `npm run build` passes.
- Run the app (launch config "pages-dev") and click through every desktop
  route at the sizes above: /, /books (grid and list), /series, /series/[id],
  /authors, /author/[id], /playlists, /playlist/[id], /favourites, /profile,
  /editprofilepage, /book/[id], /edit/[id], /add, /reader/[id] (read and
  listen), /settings and every /settings/* page, /streak, /notifications.
  Exercise every control from your Phase 0 inventory and confirm it still
  works. Check the console for errors.
- Resize to a phone (375×812) and a portrait tablet (768×1024): those UIs
  must be identical to before.
- Then: `npm run cap:sync`, `graphify update .`, and in ../pages_laptop
  `npm run sync:pages` followed by `npx vitest run`.

REPORT at the end: a table of every screen with what was removed, what
replaced it, where any relocated information/action now lives, and
before/after screenshots at 1440×900 light and dark. List anything you could
not verify.
````

---

## 8. Acceptance checklist

A desktop screen is done when every answer is "yes":

- [ ] The covers/text are the most colourful thing on screen.
- [ ] There is at most one accent-filled button per region.
- [ ] No text heavier than 400 (except the wordmark).
- [ ] No shadow on anything that does not float; no hover lift.
- [ ] No gradient except image scrims.
- [ ] No uppercase tracked text except grouped-list headers.
- [ ] Settings-like content is an inset grouped list with captions outside the
      card and inset separators.
- [ ] Modes and filters use the global segmented control; toggles use the
      switch.
- [ ] ⋯ actions open a popover and are also on right-click.
- [ ] Selection and hover look different; keyboard focus is visible.
- [ ] Only `main.css` tokens; light, Muted, dark and black all look right; all
      ten accents (incl. Black & White) work.
- [ ] 1024×640 through 2560×1440 look intentional; text lines stay readable.
- [ ] Every action and piece of information from before is still on the
      screen, and works.
- [ ] Phone and portrait-tablet are unchanged; tests and build pass; the
      laptop app was re-synced.
