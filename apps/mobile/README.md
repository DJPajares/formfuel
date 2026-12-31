# @formfuel/mobile

The native app ([ADR 0004](../../docs/decisions/0004-native-app.md)). It has sign-in, Today, live
workouts, food logging, progress and a Profile screen, and for coaches their client list, each
client's page, their training calendar and the plan builder. What it can't do yet, such as inviting a
client, opens in the web app.

- Screens are files in `app/` (Expo Router). Tabs sit at the bottom on phones and at the side from
  768 px.
- In a stack that turns into columns (`md:flex-row`), its children take `md:flex-share` or a width with
  `md:shrink`, never `md:flex-1` or `md:basis-*`: those keep the stack's sizes when a phone unfolds
  or turns (see `global.css`). The same goes for a `flex-1` that code switches on (`beside ? "flex-1" : ""`).
- A page's one main action can float over its bottom corner: `Screen`'s `floating`. The page then ends
  early enough to clear it.
- When that action also has a button in the page, wrap the button in `MainAction` instead: on a phone it
  floats only while the button is out of view.
- The pieces of a summary card (`components/summary.tsx`) are the web's: filled cards without an outline,
  a sentence-case title, rings, bars, weekly columns and a trend line. A page without a way back starts with
  `PageTitle main`, which holds the account button on phones; there is no bar with the logo.
  A page you step into starts with `SubPageTitle`. From 1280 px (`TWO_PANE_WIDTH`) a client opens beside
  the list (`components/clients/roster.tsx`).
- Today shows the copy saved on the phone first, then refreshes (`lib/use-answer.ts`). Saved copies
  are removed on sign-out.
- Coach and client view switch on Profile. Only the client list is saved on the phone: a client's own
  records, such as pain flags and readiness, are asked for each time (`lib/clients.ts`).
- A client's calendar (`lib/calendar.ts`) needs a connection: a change shows once the server has it.
- Editing a dated workout (`components/editor/`) saves by itself while typing (`lib/autosave.ts`) and
  asks before leaving when the last change couldn't be saved. The rules are the web editor's
  (`plan-draft.ts` in `packages/shared`).
- A plan (`app/plans/[planId]/`) is one draft that its page and its workouts' pages share, saved the
  same way as a whole (`lib/plans.ts`).
- Notifications (`lib/inbox.ts`) are the web's inbox, read when the app opens or comes back on screen.
  They aren't pushed to a closed app.
- Sign-in is email and password only for now. It uses Supabase; everything else goes through the API.
- Sets are saved on the phone first (`lib/outbox.ts`), then sent to `POST /sync` (`lib/sync.ts`).
- A live workout reads and writes only the phone's database (`lib/workouts.ts`), so it works offline.
  Its place (exercise, swaps, rest end time) is saved too and never synced. The rules it shares with
  the web app are in `packages/shared/src/live.ts`.
- Food logging works the same way (`lib/meals.ts` stores it, `lib/food.ts` is what screens use). Its
  rules are in `packages/shared/src/food.ts` and `food-logging.ts`.
- The rest alert is a local notification set for the rest's end (`lib/rest-alert.ts`). Android leaves
  exact alarms off by default, so the rest bar offers the setting when alerts could come late.
- Notes, pain flags and the readiness check are records like sets: saved here first, then synced. The
  phone lists only the notes written on it.
- The gym picked for a workout, and what the workout found out about it (`gymFindings`), stay with its
  place. Which gyms have an exercise is saved by `lib/gym-sets.ts` and synced.
- The phone's JavaScript engine (Hermes) lacks some built-ins that Node and browsers have, such as
  `Array.prototype.toSorted` and `Intl.PluralRules`. `index.ts` adds those two. Check a newer built-in
  against Hermes before using it, also in `packages/shared`.
- On iPhones, a screen reader has to be told about changed text, so use `components/spoken-text.tsx`.
  The saved sign-in survives deleting the app.
- To run it locally, copy `.env.example` to `.env`. Installable builds take their values from
  `eas.json`; all of them are public.

Commands:

- `pnpm --filter @formfuel/mobile build` bundles the app the way a release does.
- `pnpm --filter @formfuel/mobile theme` rebuilds `theme.css` from the web app's `globals.css`.
  The `test` script fails when it is out of date.
- The `trial` profile in `eas.json` makes an installable Android file (APK) on Expo's servers. It is
  signed with the public debug key, so use it for this trial only, never for a store release.

## Getting changes onto a phone

- **Update (no reinstall):** `.github/workflows/publish-update.yml` publishes the app's code to the
  `trial` channel when a change reaches `main`. To try a pull request on a phone first, run the same
  workflow on its branch. The app looks for an update at launch and uses it from the next launch on;
  Profile > App version gets it straight away.
- **New build (new APK):** needed when the native code changes, such as a new native package, an Expo
  upgrade or a native setting in `app.json`. `runtimeVersion` uses the `fingerprint` policy, so an
  installed app never takes an update that needs native code it doesn't have. Trigger
  `.github/workflows/build-trial-apk.yml` (**Actions → Build trial APK → Run workflow**) to build a
  fresh trial APK on EAS and get the direct download link in the job summary.
- `node node_modules/expo-updates/bin/cli.js runtimeversion:resolve --platform android`, run in
  `apps/mobile`, shows the current fingerprint. If it differs from the installed build's, that phone
  needs a new build. Started through `pnpm exec` or `npx expo-updates`, it gives another value.
- The workflow repeats the public values from `eas.json`; a test checks that they match.
