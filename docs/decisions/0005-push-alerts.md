# 0005. Alerts for a closed app: Expo's push service

- Status: Accepted when its pull request is merged · Date: 2026-12-25 · Decider: DJPajares
- PRD: §3.5, §20.3, §23 (Phase 5) · Builds on: 0004 (native app)

## Context

The native app shows the web's inbox: finished workouts, notes and pain flags, accepted invites and
workouts a coach added. It reads it when it opens, so a coach hears of a pain flag only then. Only
Google (Android) and Apple (iPhone) can wake a closed app, and both need a server to send to them.

## Decision

- **Sender:** the API sends through Expo's push service, which hands messages to Google and Apple.
  One request format covers both, and Expo already builds the app. No new secret in the API: the
  Firebase key lives on expo.dev.
- **What:** the inbox's own events, nothing new to store or keep in step. After a change that can add
  one, the API looks for activity newer than each phone's mark (`PushDevice.notifiedAt`), moves the
  mark and sends. This runs after the response, so a sync never waits for it or fails with it.
- **Words:** the person's display name and what happened. A pain flag reads as a note, and there are
  no workout names, note text or ids, because alerts show on lock screens and pass through Expo and
  Google (PRD §20.3). A tap opens the notifications.
- **Choice:** off until the person turns it on, per phone. Signing out ends it on that phone.
- **Calm:** workouts added within 30 minutes of the last ones aren't announced again, and more than
  three lines at once become one.

## Alternatives considered

- **Google and Apple directly:** one company less in between, but two protocols and two secrets in the
  API. The phone's address would change with it, and nothing else, so it stays possible.
- **Checking in the background from the phone:** Android and iPhone decide when that runs, often hours
  later, and not at all once the app is closed by hand.
- **A queue or scheduled job:** more reliable sending, but more to run. An alert that is lost still
  waits in the inbox.

## Consequences

- An alert is sent at most once and can be lost, such as when Expo is down for longer than two retries.
- Expo and Google see the display name of whoever did something. The privacy notice must name both
  before a store release.
- Expo reports delivery problems later. The API checks once, about 10 seconds after sending, and logs
  only the error code. A phone that no longer exists is dropped then or at a later send.
- iPhone needs an Apple key on expo.dev when that trial starts.
- The web app has no such alerts: a browser needs Web Push, with its own sending.

## Sources

- Sending: https://docs.expo.dev/push-notifications/sending-notifications/
- Firebase setup: https://docs.expo.dev/push-notifications/fcm-credentials/
- Work after a response: https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package
