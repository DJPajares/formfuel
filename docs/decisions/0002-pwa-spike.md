# 0002. PWA spike: can live mode run as a PWA on iPhone?

- Status: Proposed (pending the iPhone run in "How to run the spike") · Date: 2026-11-29 · Decider: DJPajares
- Issue: #6 · PRD: §1.5 (riskiest assumption), §9 (live mode), §20.1 (offline)

## Context

PRD §1.5 lists "A PWA can log sets offline and alert at the end of a rest timer on iPhone Safari"
as a riskiest assumption that decides PWA vs native. Live mode (§9.1) needs: sets saved offline and
kept across app kills, a rest timer that stays correct after the screen locks, an alert at zero
"where the platform allows", and the screen kept on during a session.

The spike adds a web app manifest, a Serwist service worker, and a dev-only `/spike` page that
logs fake sets into Dexie, runs a rest timer from a stored end timestamp, tries every alert channel
at zero (vibration, Web Audio, a service-worker notification) and the Screen Wake Lock, and writes
everything it sees to an event log you can copy.

## Findings

"Measured" is from the spike in headless Chromium (desktop engine, phone viewport). "Documented"
is from the sources at the end. The iPhone and Android columns are confirmed by the manual run
below; until then they are what the documentation says.

| Need                                  | iPhone, Safari tab                                                                     | iPhone, installed (Home Screen)                                                                  | Android Chrome (installed or tab)                                 | Measured here (Chromium)                                         |
| ------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| Offline app shell (service worker)    | Yes                                                                                    | Yes                                                                                              | Yes                                                               | Yes: page reloads offline, service worker in control             |
| Sets persist offline and after reload | Yes, but script-written data can be evicted after 7 days of Safari use without a visit | Yes; keeps its own day count, so the 7-day rule isn't expected to bite; about 60 % of disk quota | Yes                                                               | Yes: 3 sets logged, reload offline, 4th logged offline, all kept |
| Timer correct after lock / reload     | Yes, if computed from a stored end time                                                | Yes, same                                                                                        | Yes                                                               | Yes: 15 s timer read 0:13 after a reload, fired 120 ms late      |
| JavaScript while locked/backgrounded  | No: the page is suspended                                                              | No: the app is suspended                                                                         | Throttled, may be frozen                                          | n/a (headless)                                                   |
| Vibration at zero                     | No (no Vibration API)                                                                  | No                                                                                               | Yes                                                               | `navigator.vibrate` returned true                                |
| Sound at zero                         | Only while visible, and only after a tap unlocked audio                                | Same                                                                                             | Same                                                              | Audio needs a fresh tap after each reload                        |
| Notification at zero, app open        | No (`Notification` is undefined in a tab)                                              | Yes, after permission from a tap (iOS 16.4+)                                                     | Yes                                                               | Shown via the service worker once permitted                      |
| Notification at zero, screen locked   | No                                                                                     | Only by server Web Push (iOS 16.4+; Declarative Web Push 18.4+). No local scheduling             | Server push; no local scheduling (Notification Triggers are gone) | `showTrigger` unsupported                                        |
| Keep the screen on (Wake Lock)        | Yes (16.4+)                                                                            | Yes from iOS 18.4 (broken in Home Screen apps before)                                            | Yes                                                               | Acquired; released when hidden, re-requested on return           |
| Background Sync                       | No                                                                                     | No                                                                                               | Yes                                                               | n/a                                                              |

What this means for live mode:

1. **Offline logging works.** IndexedDB writes with client UUIDv7 ids survive reloads and offline
   use. Installed apps keep their data. We should still call `navigator.storage.persist()` and keep
   unsynced sets small and sync often, because Safari grants persistence on its own judgment.
2. **The timer is accurate** as long as it is computed from a stored end timestamp (as
   `offline-sync` requires). When the app comes back, it shows the right time at once.
3. **The alert at zero is the gap.** On iPhone nothing local can fire while the screen is locked:
   no vibration, no background JavaScript, no scheduled local notifications. While the app is open,
   sound and a notification work, and Wake Lock keeps the app open during a session. That is the
   normal in-gym case, and it meets PRD §9.1 ("alerts at zero where the platform allows").
4. **A lock-screen alert on iPhone needs server push.** The API would send a Web Push at the rest
   end time to an installed app (Declarative Web Push on iOS 18.4+). That needs a push
   subscription, VAPID keys and a scheduler on the server. It works only when installed, and push
   timing is not guaranteed to the second.

## Recommendation

**The PWA is enough for live mode.** Keep the PWA, and don't add an Expo app now.

- Live mode keeps the screen on with Wake Lock and alerts in-app at zero: a full-screen visual
  state, plus sound where unlocked, plus vibration on Android. With the screen on, this covers a
  normal session.
- Prompt clients to install the app to the Home Screen (needed for notifications and stable storage
  on iPhone).
- Treat a lock-screen rest alert on iPhone as a later enhancement through server Web Push, not
  native. It needs its own issue and a PRD amendment, because it adds a server scheduler and push
  data (`update-prd`).
- Revisit native (an Expo app in `apps/mobile`, per ADR 0001) only if pilot clients need any of
  these: haptics on iPhone, an exact lock-screen alert without a server, Live Activities or watch
  support, or if iPhone Wake Lock proves unreliable on the devices they use.

This becomes Accepted once the manual run on a real iPhone matches the documented column. PRD
§1.5's status for this assumption is then updated through `update-prd`.

**2026-12-23:** the owner chose to build a native app whatever this check shows, and to leave the
lock-screen alert to it instead of Web Push (ADR 0004). The iPhone run still matters: iPhone clients
use the web app until then.

## How to run the spike

The `/spike` page is served only in development, or in a production build made with
`NEXT_PUBLIC_ENABLE_SPIKE=1`. The service worker runs only in production builds, and iPhone needs
HTTPS.

1. Build and start with the spike on:
   `NEXT_PUBLIC_ENABLE_SPIKE=1 pnpm --filter @formfuel/web build && pnpm --filter @formfuel/web start`
2. Expose it over HTTPS, for example `npx cloudflared tunnel --url http://localhost:3000`, or use
   a Vercel preview with `NEXT_PUBLIC_ENABLE_SPIKE=1` once #11 lands.
3. On the iPhone, open `<url>/spike` in Safari and note the capability list. Then Share > Add to
   Home Screen and open it from the icon.
4. In the installed app, tap Allow notifications, Keep data and Keep screen on.
5. Airplane mode: log a few sets, swipe the app away, reopen it: the sets are still there.
6. Start the 60 s timer and lock the phone. Note what happens at zero, then unlock and see the log
   line ("late by … ms", and which alerts ran).
7. Start another timer and leave the app open with Keep screen on: the screen stays on and the
   alert plays at zero.
8. Tap Copy results and paste them into issue #6. Repeat steps 3 to 8 on an Android phone in Chrome.

## Sources

- WebKit, Safari 18.4 features (Wake Lock in Home Screen apps, Declarative Web Push): https://webkit.org/blog/16574/webkit-features-in-safari-18-4/
- OpenPWA, iOS Safari platform reference (push requirements, storage, quota): https://openpwa.net/reference/platforms/ios-safari/
- OpenPWA, Screen Wake Lock compatibility: https://openpwa.net/compatibility/wake-lock/
- OpenPWA, Web Push on iOS 16.4+: https://openpwa.net/reference/notifications/ios-safari-push/
- MobiLoud, PWAs on iOS in 2026 (vibration, background work; a vendor of native conversions): https://www.mobiloud.com/blog/progressive-web-apps-ios/
