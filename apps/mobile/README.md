# @formfuel/mobile

The native app ([ADR 0004](../../docs/decisions/0004-native-app.md)). Today it is only a trial
screen for the ADR's "To prove first" list: sets that survive closing the app offline, and how late
the rest alert is on a locked phone. It has no sign-in and sends nothing to the API.

- `pnpm --filter @formfuel/mobile build` bundles the app the way a release does.
- `pnpm --filter @formfuel/mobile theme` rebuilds `theme.css` from the web app's `globals.css`.
  The `test` script fails when it is out of date.
- The `trial` profile in `eas.json` makes an installable Android file (APK) on Expo's servers. It is
  signed with the public debug key, so use it for this trial only, never for a store release.
