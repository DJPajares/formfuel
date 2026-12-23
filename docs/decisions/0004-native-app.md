# 0004. Native app: Expo in `apps/mobile`, on the same API

- Status: Accepted · Date: 2026-12-23 · Decider: DJPajares
- PRD: §3.1, §4.3, §23 (Phase 5) · Builds on: 0001 (stack), 0002 (PWA spike)

## Context

The web app is an installable PWA. ADR 0002 found one gap no local web code can close: on a locked
iPhone nothing can fire, so there is no rest alert. Server push could cover part of it, but needs a
signal and isn't exact, and the owner chose to leave that alert to a native app. A native app also
brings haptics, Live Activities and a place in the app stores.

The owner decided to build a native app whatever the iPhone check of the PWA shows, for coaches as
well as clients.

## Decision

**One app for both roles**, released in steps. The web app stays, with every feature.

1. Client: Today, live workout, food, progress.
2. Everyday coach work: client list, client progress, inbox and notifications.
3. Plan builder and calendar editing. Until then the app sends coaches to the web for these.

The coach and client switch is part of the app's structure from step 1.

| Layer           | Choice                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| App             | Expo (React Native) with TypeScript and Expo Router, in `apps/mobile`                                  |
| Styling         | Uniwind (Tailwind CSS 4 for React Native)                                                              |
| Offline         | `expo-sqlite` for data and the write queue, with the same `POST /sync` contract as the web (PRD §20.1) |
| Rest alert      | Local notifications (`expo-notifications`), scheduled on the phone when a rest starts                  |
| Lock screen     | Live Activity on iPhone (`expo-widgets`), after the basic alert works                                  |
| Auth            | Supabase Auth, as on the web                                                                           |
| API, data       | No change: the app uses the Hono API and its typed client                                              |
| i18n            | `use-intl`, the core of next-intl, with the same message format                                        |
| Builds, release | Expo Application Services (EAS), which also builds for iPhone without a Mac                            |
| Updates         | EAS Update for changes without native code; other changes need a new build (added 2026-12-23)          |

Versions are the current stable ones when the work starts (Expo SDK 58 with React Native 0.88 on
the decision date).

**Shared with the web:** brand tokens, business rules (`packages/shared`), the typed API client,
messages, icons and the muscle artwork. The tokens move from `apps/web/app/globals.css` into a
shared package as the first step of the build.

**Not shared:** UI components. The web ones are built on the browser's DOM and don't run in React
Native. Both apps keep the same component names, variants and look.

## Alternatives considered

- **Capacitor around the web app:** reuses the screens, but loading the hosted site isn't meant for
  production, and web sign-in relies on a server callback. It stays the fallback.
- **Swift and Kotlin:** the best platform fit, but two more codebases for a solo builder, sharing
  none of the TypeScript rules.
- **PWA with Web Push:** works only when installed and online, with no exact timing.
- **One UI library for web and native:** means rebuilding a working web app.
- **NativeWind:** its stable version targets Tailwind CSS 3; the web app uses 4.

## Consequences

- Easy: one language, one API and one set of rules. Logging behaves the same on both.
- Harder: every client feature now has two front ends. Releases go through store review, and older
  app versions stay in use, so API changes must keep working for them.
- Android: exact alarms need a permission that Android 14 and later deny by default, and some phones
  delay other alarms. The alert must still be useful when it is a little late.
- Cost: Expo is free for 15 Android and 15 iPhone builds a month. Apple Developer is USD 99 a year,
  needed from the first iPhone test. Google Play is USD 25 once.
- Before a store release: an Apple-approved sign-in option beside Google (App Review 4.8), a
  reviewed privacy notice, and FormFuel's own Supabase project, so deleting an account can remove
  the sign-in too. New personal Google Play accounts must test with 12 people for 14 days.

## To prove first

Before building screens, a small trial on real phones checks:

- Sets logged in airplane mode survive closing the app, and sync once.
- The rest alert fires on a locked iPhone and a locked Android phone, and how late it is.
- The repo's pnpm setup and TypeScript 7 work with Expo.
- Uniwind reads the shared brand tokens.

If one of these fails, revisit this decision before going on.

**Results so far** (2026-12-23, one Android phone, phone locked, one run each):

- Sets survive airplane mode and closing the app, and sync once: 3 sets logged offline were 3 sets on
  the account. Against a local API this also held after a lost server answer and a full resend.
- Rest alert without the exact alarm permission: 11.3 s late for a 15 s rest and 90.3 s late for a
  120 s rest, too late to use. With it: 0.2 s late for 120 s, and 0.1 s as an alarm clock alarm. The
  app has to ask for the permission and say what happens without it.
- pnpm, TypeScript 7 and the brand tokens work with Expo and Uniwind.
- Plural messages need an `Intl.PluralRules` polyfill, with data for each language.
- iPhone is untested.

## Sources

- Expo SDK versions: https://docs.expo.dev/versions/latest/
- Local notifications and Android exact alarms: https://docs.expo.dev/versions/latest/sdk/notifications/
- Live Activities: https://docs.expo.dev/versions/latest/sdk/widgets/
- Monorepos: https://docs.expo.dev/guides/monorepos/
- Uniwind themes: https://docs.uniwind.dev/theming/global-css
- `use-intl`: https://next-intl.dev/docs/environments/core-library
- Expo pricing: https://expo.dev/pricing
- Google Play testing rule: https://support.google.com/googleplay/android-developer/answer/14151465
