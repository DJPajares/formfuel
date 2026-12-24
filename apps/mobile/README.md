# @formfuel/mobile

The native app ([ADR 0004](../../docs/decisions/0004-native-app.md)). It has sign-in, Today and a
Profile screen with the trial's test tools. What it can't do yet, such as running a workout, opens in
the web app.

- Screens are files in `app/` (Expo Router). Tabs sit at the bottom on phones and at the side from
  768 px.
- Today shows the copy saved on the phone first, then refreshes (`lib/use-answer.ts`). Saved copies
  are removed on sign-out.
- Sign-in is email and password only for now. It uses Supabase; everything else goes through the API.
- Sets are saved on the phone first (`lib/outbox.ts`), then sent to `POST /sync` (`lib/sync.ts`).
- "Check my account" finishes a test workout of warm-up sets on the signed-in account, so it
  counts as a finished workout, for the coach too, until "Remove test workout". Warm-ups never count
  toward PRs or volume.
- To run it locally, copy `.env.example` to `.env`. Installable builds take their values from
  `eas.json`; all of them are public.

Commands:

- `pnpm --filter @formfuel/mobile build` bundles the app the way a release does.
- `pnpm --filter @formfuel/mobile theme` rebuilds `theme.css` from the web app's `globals.css`.
  The `test` script fails when it is out of date.
- The `trial` profile in `eas.json` makes an installable Android file (APK) on Expo's servers. It is
  signed with the public debug key, so use it for this trial only, never for a store release.

## Getting changes onto a phone

- **Update (no reinstall):** `.eas/workflows/publish-update.yml` publishes the app's code to the
  `trial` channel when a change reaches `main`. To try a pull request on a phone first, run the same
  workflow on its branch. The app looks for an update at launch and uses it from the next launch on;
  Profile > App version gets it straight away.
- **New build (new APK):** needed when the native code changes, such as a new native package, an Expo
  upgrade or a native setting in `app.json`. `runtimeVersion` uses the `fingerprint` policy, so an
  installed app never takes an update that needs native code it doesn't have.
- `pnpm --filter @formfuel/mobile exec expo-updates runtimeversion:resolve --platform android` shows the
  current fingerprint. If it differs from the installed build's, that phone needs a new build.
- The workflow repeats the public values from `eas.json`; a test checks that they match.
