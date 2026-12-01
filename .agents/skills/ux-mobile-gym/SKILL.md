---
name: ux-mobile-gym
description: Use when building or reviewing any FormFuel screen or flow (issues tagged Expertise ux), especially live workout mode, the Today screen and food logging. Ensures one-thumb, glanceable, dark-first, accessible UI.
---

# Mobile in-gym and coach UX for FormFuel

Tokens and visual rules: `docs/brand/README.md`. Requirements: PRD §4, §8, §9, §12.

## Rules (must)

- Every screen supports phone (360-767 px), tablet (768-1023 px) and desktop (1024 px+) for both
  coaches and clients, with the same capabilities on each (PRD §4.3). Never phone-only or desktop-only.
- Live mode and food quick-add: tappable controls at least 48 x 48 px with 8 px spacing on every
  layout; primary actions in the bottom half of a phone screen and within thumb reach on tablet.
- Navigation: bottom bar on phone, rail on tablet, sidebar on desktop; same destinations; a
  coach/client view switch for users with both capabilities.
- State survives resize, rotation and split-screen (in-progress workout, unsaved plan edits).
- Completing a set with correct pre-filled values takes exactly one tap. No confirm dialogs in live mode.
- Never block a tap on the network. Offline state is a calm "Saved on this device" indicator.
- All user-facing text comes from next-intl messages.
- Contrast meets WCAG 2.2 AA in dark and light themes; color is never the only signal (set types, flags).
- Respect `prefers-reduced-motion`. Rest timer completion uses vibration where available plus a visible state.
- Video never autoplays or prefetches; images first.
- Coach workspace is fully keyboard operable with visible focus; drag-and-drop has a button alternative.
- Visual tone is modern, premium, warm, and enjoyable — never transactional or enterprise-like.
- Coach summaries and digests must be calm and low-stress: show a focused root overview at a glance and separate detailed breakdowns into dedicated sub-pages instead of stacking dense lists on one screen.

## Defaults (should)

- Steppers for weight and reps (weight step 2.5 kg / 5 lb, long-press for faster); tap the number to type.
- Day header order: title, muscle tags, estimated duration, weekly progress.
- Empty states offer the next action ("Start from a template"); errors say what happened and what to do.
- Bottom sheets for secondary actions on phone; dialogs or popovers on tablet and desktop.
- List and detail side by side on tablet and desktop; pushed screen with back on phone.
- Coach plan builder on phone: one column, reorder with move buttons, sets edited in a sheet.

## Anti-patterns

- Small icon-only buttons in live mode, or primary actions at the top of the screen.
- A screen that only stretches the phone layout on desktop, or hides features on phone ("open on desktop").
- Breakpoints keyed on user agent or device type instead of width.
- Spinners or toasts after each set; modals interrupting rest.
- Tables on mobile client screens; walls of exercise text.
- Enterprise/transactional coach layouts: flat KPI grids stacked above raw audit logs, dense `divide-y` lists, or alarmist red banners on overview screens.
- Hard-coded strings, raw `<div onClick>` instead of buttons.

## Checklist

- [ ] Checked at 360 px, 390 px, 768 px (portrait tablet), 1024 px and 1440 px, in both roles where the screen applies.
- [ ] One-handed on a phone; rotation and resize keep state.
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
