# FormFuel design system

Dark-mode first, glanceable, one-thumb. This doc sets the tokens and rules; components come from
shadcn/ui and are themed with these tokens in `apps/web`. Exact color values are set in the design
system issue (#10) and must pass WCAG 2.2 AA contrast in both themes.

## Principles

1. **Glance, then act.** The next action and the numbers that matter (weight, reps, time left) are
   the largest things on screen.
2. **One thumb in the gym.** Primary actions sit in the bottom half; nothing important needs a reach
   to the top corners.
3. **Color means something.** Neutral surfaces; color only for the primary action, set types, PRs,
   pain flags and status.
4. **Quiet until needed.** Details, video and history are one tap away, never in the way.

## Tokens

| Token | Purpose |
|---|---|
| `background`, `surface`, `surface-raised` | Near-black base and two elevation steps (dark); off-white equivalents (light) |
| `foreground`, `muted-foreground` | Primary and secondary text; both AA on every surface |
| `primary` / `primary-foreground` | The one accent: start workout, complete set, save |
| `set-warmup`, `set-working`, `set-drop` | Set-type labels; always paired with a text label |
| `pr` | PR highlights in summaries and history |
| `danger` | Pain flags and destructive actions |
| `success`, `warning` | Sync status, targets met or exceeded |
| `muscle-primary`, `muscle-secondary` | Muscle indicator fills on body diagrams |
| `radius` | 12 px cards, 999 px pills |

## Type

- One sans-serif family with tabular numerals for all weights, reps, timers and macros.
- Live mode: set values at 28 to 32 px, rest timer at 48 px or more.
- Body 16 px minimum on mobile; never below 14 px anywhere.

## Touch targets and layout

- Live workout mode and food quick-add: every tappable control at least **48 x 48 px**, with 8 px
  minimum spacing.
- Elsewhere on mobile: at least 44 x 44 px. Coach desktop: at least 24 x 24 px (WCAG 2.2 AA minimum).
- Client layouts at 360 to 430 px first; coach layouts at 1280 px first and usable at 768 px.

## Motion

- Motion confirms an action (set completed, timer done) and lasts 150 to 250 ms.
- Respect `prefers-reduced-motion`: replace movement with instant state changes.
- The rest timer completion also uses vibration where the platform allows, never motion alone.

## Imagery

- Exercise images: clean, consistent illustrations or photos on a neutral background, showing the
  key position. Same aspect ratio (4:3) across the library. Alt text names the exercise and position.
- Muscle indicators: a simple front and back body diagram with primary and secondary fills.

## Do and don't

| Do | Don't |
|---|---|
| Pre-fill and let the user confirm with one tap | Ask the user to type values that are probably unchanged |
| Show "Saved on this device" calmly when offline | Show error banners or spinners because the network is down |
| Use set-type labels with color | Use color alone to show a set type or a flag |
| Load video only on tap | Autoplay or prefetch video |
