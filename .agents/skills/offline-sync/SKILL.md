---
name: offline-sync
description: Use when touching the service worker, IndexedDB (Dexie), the sync queue or sync API endpoints, live workout mode, or food logging (issues tagged Expertise offline). Ensures a logged set is never lost or duplicated.
---

# Offline-first PWA and sync for FormFuel

Requirements: PRD §20.1, §9. Results of the iPhone spike (issue #6) go in Lessons.

## Rules (must)

- Every client write goes to IndexedDB first, then to the outbound queue. The UI updates from the
  local store, never from the network response.
- Records created on the client use UUIDv7 ids generated on the client.
- The sync API endpoint is idempotent: upsert by id; replaying a batch changes nothing.
- Each record carries `updatedAt` (client clock) and the server keeps the latest per record
  (last-write-wins); deletes are soft (`deletedAt`) until synced.
- The queue survives reloads and app kills; retries use exponential backoff with jitter, capped.
- Sync batches are bounded (for example 100 records) and authorized per record on the server.
- The service worker caches the app shell and the active plan; it never caches API writes.
- Live mode state (current exercise, rest timer end time) is persisted, and the timer is computed
  from a stored end timestamp, not by counting ticks.

## Defaults (should)

- Trigger sync on reconnect (`online` event), on app foreground, and after each write (debounced).
- Show sync status: "Saved on this device" / "Synced" with the pending count.
- Use Background Sync where supported, but never depend on it (iOS Safari lacks it).

## Anti-patterns

- `await fetch()` before updating the UI after a tap.
- Server-generated ids for offline-created records (duplicates on retry).
- Timers based on `setInterval` counts (drift and pause when the screen locks).
- Clearing the local queue before the server acknowledges each record.

## Checklist

- [ ] Airplane-mode session completes and syncs on reconnect without duplicates.
- [ ] Reload mid-session restores sets and the rest timer.
- [ ] Sync endpoint idempotency covered by a unit test.
- [ ] Per-record authorization on sync.

## References

- Serwist: https://serwist.pages.dev/
- Dexie: https://dexie.org/docs/
- MDN, offline and background operation: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation
- RFC 9562 (UUIDv7): https://www.rfc-editor.org/rfc/rfc9562

## Lessons

<!-- One line per mistake that happened on this project, with date. -->

- 2026-11-29: `localDate` (sessions, food) comes from the device as a `YYYY-MM-DD` string. Never
  derive it on the server from `startedAt` or `new Date()` (Vercel runs in UTC). For a Prisma
  `@db.Date`, store UTC midnight of that string. Timestamps stay UTC; devices convert for display.
