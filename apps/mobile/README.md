# @formfuel/mobile

The native app ([ADR 0004](../../docs/decisions/0004-native-app.md)). Today it is only a trial
screen for the ADR's "To prove first" list: sets logged offline that reach the account exactly once,
and how late the rest alert is on a locked phone.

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
