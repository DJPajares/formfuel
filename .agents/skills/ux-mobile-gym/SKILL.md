---
name: ux-mobile-gym
description: Use when building or reviewing any FormFuel screen or flow (issues tagged Expertise ux), especially live workout mode, the Today screen and food logging. Ensures one-thumb, glanceable, dark-first, accessible UI.
---
# Mobile in-gym and coach UX for FormFuel

Tokens and visual rules: `docs/brand/README.md`. Requirements: PRD §4, §8, §9, §12.

## Rules (must)
- Live mode and food quick-add: tappable controls at least 48 x 48 px with 8 px spacing; primary
  actions in the bottom half of a 390 px wide screen.
- Completing a set with correct pre-filled values takes exactly one tap. No confirm dialogs in live mode.
- Never block a tap on the network. Offline state is a calm "Saved on this device" indicator.
- All user-facing text comes from next-intl messages.
- Contrast meets WCAG 2.2 AA in dark and light themes; color is never the only signal (set types, flags).
- Respect `prefers-reduced-motion`. Rest timer completion uses vibration where available plus a visible state.
- Video never autoplays or prefetches; images first.
- Coach workspace is fully keyboard operable with visible focus; drag-and-drop has a button alternative.

## Defaults (should)
- Steppers for weight and reps (weight step 2.5 kg / 5 lb, long-press for faster); tap the number to type.
- Day header order: title, muscle tags, estimated duration, weekly progress.
- Empty states offer the next action ("Start from a template"); errors say what happened and what to do.
- Bottom sheets for secondary actions on mobile; dialogs only on desktop.

## Anti-patterns
- Small icon-only buttons in live mode, or primary actions at the top of the screen.
- Spinners or toasts after each set; modals interrupting rest.
- Tables on mobile client screens; walls of exercise text.
- Hard-coded strings, raw `<div onClick>` instead of buttons.

## Checklist
- [ ] Works at 360 and 390 px widths and one-handed.
- [ ] Targets >= 48 px in live mode and quick-add.
- [ ] Empty, loading, error and offline states designed.
- [ ] AA contrast in both themes; no color-only meaning.
- [ ] Keyboard access and focus order on coach screens.

## References
- WCAG 2.2: https://www.w3.org/TR/WCAG22/
- Material touch target guidance: https://m3.material.io/foundations/designing/structure
- Apple HIG, layout and touch targets: https://developer.apple.com/design/human-interface-guidelines/layout

## Lessons
<!-- One line per mistake that happened on this project, with date. -->
