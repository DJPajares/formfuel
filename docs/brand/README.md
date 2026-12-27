# FormFuel design system

Dark-mode first, glanceable, one-thumb. This doc sets the tokens and rules; components come from
shadcn/ui and are themed with these tokens in `apps/web`. The color values live in
`apps/web/app/globals.css` (dark by default; each device picks Auto, which follows the system, Dark or Light), and
`apps/web/lib/contrast.test.ts` fails `pnpm test` (and CI) if any text or control token drops below WCAG 2.2 AA.

## Principles

1. **Glance, then act.** The next action and the numbers that matter (weight, reps, time left) are
   the largest things on screen.
2. **One thumb in the gym.** Primary actions sit in the bottom half; nothing important needs a reach
   to the top corners.
3. **Color means something.** Neutral surfaces; color only for the primary action, set types, PRs,
   pain flags and status.
4. **Quiet until needed.** Details, video and history are one tap away, never in the way.
5. **Modern, premium, and human — never enterprise.** FormFuel should feel warm, tactile, and
   genuinely enjoyable to open for both clients and coaches — not like a transactional back-office
   tool or spreadsheet. Use generous spacing, crisp visual hierarchy, expressive progress visuals
   (rings, day-dots, pills), and tasteful celebration for wins (PRs, weekly targets hit).
6. **Calm overview first; details on their own page.** Coach dashboards and summaries must never
   feel overwhelming or stressful. Lead with a focused root view that tells the story at a glance,
   and separate dense breakdowns (session logs, PR lists, care/pain notes, readiness trends) into
   dedicated sub-pages or drill-in views. Keep care/pain indicators calm and actionable rather than
   alarmist.

## Tokens

| Token                                       | Purpose                                                               |
| ------------------------------------------- | --------------------------------------------------------------------- |
| `background`, `surface`, `surface-raised`   | Navy base and two elevation steps (dark); oat and lighter oat (light) |
| `foreground`, `muted-foreground`            | Primary and secondary text; both AA on every surface                  |
| `primary` / `primary-foreground`            | The one accent: start workout, complete set, save                     |
| `energy`, `energy-foreground`, `energy-ink` | Rest and set timers: fill, text on the fill, text in its hue          |
| `coach` / `coach-foreground`                | Coach workspace role badge, avatar silhouette and active nav cue      |
| `set-warmup`, `set-working`, `set-drop`     | Set-type labels; always paired with a text label                      |
| `pr`                                        | PR highlights in summaries and history                                |
| `danger`                                    | Pain flags and destructive actions                                    |
| `success`, `warning`                        | Sync status, targets met or exceeded                                  |
| `muscle-primary`, `muscle-secondary`        | Muscle indicator fills on body diagrams                               |
| `muscle-body`, `muscle-idle`                | The body diagram's figure and its muscles that aren't worked          |
| `muscle-groove`                             | The thin lines between muscles on the body diagram                    |
| `radius`                                    | 12 px controls, 26 px summary cards, 999 px pills                     |

## Palette: Cobalt & Cyan

Electric cyan on midnight navy in dark mode; royal cobalt on warm oat in light mode (cyan is only
2.4:1 on white, so it never carries light-mode text). Light mode adds tangerine `#FF783D` as the
`energy` accent for rest and set timers. It is only 2.1 to 2.5:1 on oat, so it is only ever a fill
with navy text; text and timer rings in its hue use `energy-ink`. In dark mode `energy` is the cyan.
Blue belongs to the brand, so set-type labels use other hues. `globals.css` holds these as
`oklch()`; the hex values are for design tools.

| Token                   | Dark      | Light     |
| ----------------------- | --------- | --------- |
| `background`            | `#0B1120` | `#F2EEE3` |
| `surface`               | `#141E35` | `#FBF9F2` |
| `surface-raised`        | `#1E2B49` | `#E9E5D6` |
| `foreground`            | `#F1F5F9` | `#0B1120` |
| `muted-foreground`      | `#9AA9BF` | `#5C5648` |
| `primary`, `ring`       | `#38B0F8` | `#1D4ED8` |
| `primary-foreground`    | `#041526` | `#FFFFFF` |
| `energy`                | `#38B0F8` | `#FF783D` |
| `energy-foreground`     | `#041526` | `#0B1120` |
| `energy-ink`            | `#38B0F8` | `#A63D0C` |
| `coach`                 | `#A78BFA` | `#6D28D9` |
| `coach-foreground`      | `#0B1120` | `#FFFFFF` |
| `set-warmup`, `warning` | `#FBBF24` | `#9A4A0A` |
| `set-working`           | `#A78BFA` | `#6D28D9` |
| `set-drop`              | `#F472B6` | `#BE185D` |
| `pr`                    | `#FACC15` | `#8A5A06` |
| `success`               | `#34D399` | `#04704F` |
| `danger`                | `#F87171` | `#B91C1C` |
| `muscle-primary`        | `#38B0F8` | `#1D4ED8` |
| `muscle-secondary`      | `#3E86C0` | `#5079D0` |
| `muscle-body`           | `#22304F` | `#E3DECD` |
| `muscle-idle`           | `#31446F` | `#CFC8B3` |
| `muscle-groove`         | `#141E35` | `#B5AD96` |
| `input`                 | `#6E7E96` | `#857F6E` |

## Logo

The mark is a forward-leaning F whose middle bar breaks away in the accent color: the "fuel" bar.
Sources are in `logo/`:

| File                    | Use                                                                      |
| ----------------------- | ------------------------------------------------------------------------ |
| `mark-dark.svg`         | Mark alone on dark: `#F1F5F9` F, cyan `#38B0F8` bar                      |
| `mark-light.svg`        | Mark alone on light: navy `#0B1120` F, cobalt `#1D4ED8` bar              |
| `app-icon.svg`          | Rounded navy tile, the source of `icon-192.v2.png` and `icon-512.v2.png` |
| `app-icon-square.svg`   | Full-square navy tile, the source of `apple-icon.png` (iOS rounds it)    |
| `app-icon-maskable.svg` | Full-bleed tile, mark at 80% inside the safe circle (Android)            |
| `favicon.svg`           | Favicon tile with the mark at 120%, the source of `favicon.ico`          |

`apps/web/app/icon.svg` is the browser favicon and swaps to a white tile in a light browser theme.
In the app, use `BrandMark` (`components/brand-mark.tsx`). It is filled with the `foreground` and
`primary` tokens, so it follows the theme. Next to the app name, leave a gap of about 40% of the
mark's height; elsewhere, keep clear space of at least half its height. Don't recolor the bar outside
the brand accents, and in the app don't show the mark smaller than 20 px tall (favicons are the
exception).

To re-export the PNGs, render each SVG at its size in a browser (for example Playwright with
`omitBackground: true`), then build `favicon.ico` from the 16, 32 and 48 px renders of `favicon.svg`. When the app icons change,
bump the version in their file names (`icon-192.v2.png` to `.v3`) and in `app/manifest.ts`:
installed apps only pick up a new icon when its URL changes.

## Type

- One sans-serif family with tabular numerals for all weights, reps, timers and macros.
- Live mode: the shown set's values at 60 to 88 px (never below 48 px), rest timer at 48 px
  or more (36 px on phones under 360 px wide).
- Body 16 px minimum on mobile; never below 14 px anywhere.

## Touch targets and layout

- Live workout mode and food quick-add: every tappable control at least **48 x 48 px**, with 8 px
  minimum spacing.
- Elsewhere on phone and tablet: at least 44 x 44 px. Desktop with a pointer: at least 24 x 24 px
  (WCAG 2.2 AA minimum), but use 44 px wherever the same component also renders on touch.
- Three layouts for every screen and every role (PRD §4.3): phone 360 to 767 px, tablet 768 to
  1023 px, desktop 1024 px and up. Tailwind breakpoints: base = phone, `md` (768) = tablet,
  `lg` (1024) = desktop. Use container queries for components that sit in panes of varying width.
- Navigation: bottom bar (phone), rail (tablet), sidebar (desktop), same destinations everywhere.
- The phone's bottom bar floats 12 px from the edges, with a notch that holds the current tab in a
  48 px circle of the role's accent. Its shape and sizes are `NAV_BAR` in `packages/shared`, for the
  web and the native app alike. Every tab keeps its label.
- Only the current tab pops out of that bar, and the bar never holds an action. On a phone a page's one
  main action (Start workout, New plan) is a labeled pill above the bar, at the right, and shows only
  while the page's own button is out of view: `FloatingAction` on the web, `MainAction` in the app.
- Phones have no top bar. A main page opens with `PageHeader`: its title, its main action and the
  account button. A page you step into opens with `SubPageHeader`: a round back button and its title.
- Content max width about 1200 px on desktop; text columns about 70 characters.
- Client screens start phone-first; coach screens start desktop-first; both must be complete on all three.

## Summary cards

- The numbers that matter sit in summary cards with a ring, bars, weekly columns or a trend line,
  never in plain text rows. Build them from `components/summary.tsx` in `apps/web` and the
  `summary-card` utility.
- Cards are filled, with no outline, gradient or glow. Titles and labels are in sentence case.
- Give each fact one place on a page: a second copy of it is clutter.
- A chart is one image with a text label for screen readers, and its values are also written out.
- A list of workouts is plain rows on the page (date, muscle figure, name); only the one that is up
  is a filled card, with a round start button.
- "Saving…" shows only while something is pending. Never announce that everything is saved.
- `success` marks food and targets met, `primary` marks training, `pr` marks new bests.

## Controls

- Build every control from the shadcn/ui components in `apps/web/components/ui` (Base UI
  primitives), never a raw `<button>`, `<input>`, `<select>`, `<textarea>` or `<dialog>`. oxlint's
  `react/forbid-elements` enforces this outside `components/ui`. Missing one? Add it with
  `pnpm dlx shadcn@latest add <name>` in `apps/web`, then theme it to these tokens.
- Choice from a list: `Select`. Two to four mutually exclusive options shown at once: `ToggleGroup`.
  Modal on phone: `Sheet` from the bottom, or a `Dialog` styled as a bottom sheet below `md`.
- Size triggers and items for touch: `h-11` (44 px) on phone and tablet. At `lg` they drop to the
  same 36 px as `Input` and `Button`, never below 24 px.
- Native pickers are the one allowed exception, where they are clearly better on a phone: dates
  and times use `<Input type="date">` (or `time`) so the phone's own wheel or calendar opens.
  Say why in a comment beside it.
- Scrolling areas use `ScrollShadow` (`components/ui/scroll-shadow.tsx`), never a raw
  `overflow-*-auto`: edges fade only where there is more to scroll to. Horizontal rows hide their
  scrollbar (a mouse wheel still scrolls them). A sheet whose content can outgrow the screen takes
  `scrollable` on `SheetContent`. Pages inside the app shell get top and bottom fades from
  `PageScrollShadow`, since they scroll the window. Those fades are `background`-colored
  overlays, not a mask: keep them on the plain page background. A page with its own sticky bottom
  bar marks it `data-page-sticky-bottom` to drop the bottom fade, and sticky side panels stick at
  `top-(--page-fade)` so the top fade never covers them.

## Motion

- Use `motion` (`motion/react-m` with `LazyMotion` + `domAnimation`, wrapped globally in
  `<MotionConfig reducedMotion="user">`) for tactile springs and layout transitions. No
  glows or pulsing borders: in live mode the shown set stands out by size, and rest by its fill
  color. Keep `tw-animate-css` for shadcn/Base UI primitives.
- Motion confirms an action (set completed, timer done) and stays snappy (150 to 250 ms or crisp
  springs).
- Respect `prefers-reduced-motion`: replace movement with instant state changes, and disable
  ambient infinite loops when `useReducedMotion()` is true.
- The muscle figure enlarges like a photo: it grows out of the picture that was tapped (260 ms) and
  shrinks back into it, readable the whole way. Drawers are for quick choices, not for looking.
- The bottom bar's circle and notch slide to the new tab (350 ms, transforms only) while the page
  itself changes at once. Never hold a page back for the bar.
- The rest timer completion also uses vibration where the platform allows, never motion alone.

## Imagery

- Exercise images: clean, consistent illustrations or photos on a neutral background, showing the
  key position. Same aspect ratio (4:3) across the library. Alt text names the exercise and position.
- Muscle indicators: a front and back anatomical body diagram (`packages/shared` muscle map),
  traced from a standing anatomical figure with the arms slightly out, with primary muscles in
  `muscle-primary` and secondary ones in the softer `muscle-secondary`. Muscles get soft edge
  shading, and face, hands and feet light shading so the figure reads as a person, at every size.
  Muscle-fibre texture shows only where the diagram is about 128 px wide or more (previews and
  guides), not in list thumbnails.

## Do and don't

| Do                                                     | Don't                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------ |
| Pre-fill and let the user confirm with one tap         | Ask the user to type values that are probably unchanged      |
| Show "Saved on this device" calmly when offline        | Show error banners or spinners because the network is down   |
| Use set-type labels with color                         | Use color alone to show a set type or a flag                 |
| Load video only on tap                                 | Autoplay or prefetch video                                   |
| Rearrange the same content per layout (columns, panes) | Hide a feature on phone or show a "use desktop" message      |
| Lead with a calm root pulse; drill into detail pages   | Cram KPI tables, logs, PRs, and flags onto one dense screen  |
| Celebrate wins with tactile visuals and warm microcopy | Design coach views like sterile, transactional enterprise UI |
