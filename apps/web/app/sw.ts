/// <reference lib="webworker" />
// Service worker source, bundled by the Serwist route handler (app/serwist/[path]/route.ts).
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";
import type { RestNotifyMessage } from "@/lib/rest-notify";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  // Never cache cross-origin requests (the API, Supabase): the Cache API keys on the URL only, so a
  // cached authenticated response could be served to another user or while offline. Offline
  // product data lives in IndexedDB (offline-sync), not in the service worker cache.
  runtimeCaching: [
    { matcher: ({ sameOrigin }) => !sameOrigin, handler: new NetworkOnly() },
    ...defaultCache,
  ],
});

// Rest notifications (lib/rest-notify.ts): the page sends each rest when it starts, and this
// worker shows a notification when it ends, unless the live workout is on screen (its own alarm
// shows there). A browser lets a worker wait only a few minutes, so the page also sends "due".
const REST_TAG = "formfuel-rest";
let pendingRest: { key: string; cancel: () => void } | null = null;
let notifiedRest: string | null = null;
/**
 * How late a rest may still notify. The page's backup can arrive up to a minute late (hidden tabs'
 * timers are throttled); later than this, or when a frozen page wakes, the moment has passed.
 */
const REST_LATE_MS = 90_000;

/** Whether the session still has this rest in the device store (not skipped, changed or ended). */
async function restStillDue(sessionId: string, endsAt: number): Promise<boolean> {
  return new Promise((resolve) => {
    const open = indexedDB.open("formfuel");
    open.addEventListener("error", () => resolve(false));
    // The store doesn't exist yet: nothing to notify.
    open.addEventListener("upgradeneeded", () => open.transaction?.abort());
    open.addEventListener("success", () => {
      const database = open.result;
      try {
        const request = database
          .transaction("workoutSessions", "readonly")
          .objectStore("workoutSessions")
          .get(sessionId);
        request.addEventListener("success", () => {
          const row = request.result as
            | {
                completedAt: string | null;
                deletedAt: string | null;
                rest?: { endsAt: number } | null;
              }
            | undefined;
          resolve(
            row !== undefined &&
              row.completedAt === null &&
              row.deletedAt === null &&
              row.rest?.endsAt === endsAt,
          );
        });
        request.addEventListener("error", () => resolve(false));
      } catch {
        resolve(false);
      } finally {
        // Closes once the read is done.
        database.close();
      }
    });
  });
}

async function notifyRestOver(message: RestNotifyMessage): Promise<void> {
  const key = `${message.sessionId}:${message.endsAt}`;
  if (notifiedRest === key || Date.now() - message.endsAt > REST_LATE_MS) return;
  if (!(await restStillDue(message.sessionId, message.endsAt))) return;
  // The live workout in front of the user shows its own full-screen alarm.
  const windows = await self.clients.matchAll({ type: "window" });
  const onScreen = windows.some(
    (client) =>
      client.visibilityState === "visible" &&
      client.focused &&
      new URL(client.url).pathname === new URL(message.url, self.location.origin).pathname,
  );
  if (onScreen || notifiedRest === key) return;
  // The worker may have restarted since it showed this rest, so the shown one carries its key too.
  const shown = await self.registration.getNotifications({ tag: REST_TAG });
  if (shown.some((old) => (old.data as { key?: string } | null)?.key === key)) return;
  notifiedRest = key;
  // Closing the last one first makes the new one alert again instead of replacing it silently.
  for (const old of shown) old.close();
  await self.registration.showNotification(message.title, {
    body: message.body,
    tag: REST_TAG,
    icon: "/icons/icon-192.v2.png",
    data: { url: message.url, key },
  });
}

self.addEventListener("message", (event) => {
  const message = event.data as RestNotifyMessage | null;
  if (message?.type !== "rest-notify") return;
  if (message.when === "due") {
    event.waitUntil(notifyRestOver(message).catch(() => undefined));
    return;
  }
  // One rest at a time: a new one (or more time on this one) replaces the waiting timer.
  pendingRest?.cancel();
  const key = `${message.sessionId}:${message.endsAt}`;
  event.waitUntil(
    new Promise<void>((resolve) => {
      const timer = setTimeout(
        () => {
          if (pendingRest?.key === key) pendingRest = null;
          void notifyRestOver(message)
            // Permission taken back since: nothing to show.
            .catch(() => undefined)
            .finally(resolve);
        },
        Math.max(0, message.endsAt - Date.now()),
      );
      pendingRest = {
        key,
        cancel: () => {
          clearTimeout(timer);
          resolve();
        },
      };
    }),
  );
});

// Tapping a notification opens the app: the workout it names (a rest notification), or the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | null)?.url ?? "/";
  const path = new URL(url, self.location.origin).pathname;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const exact = windows.find((client) => new URL(client.url).pathname === path);
      if (exact) return exact.focus();
      const open = windows[0];
      if (!open) return self.clients.openWindow(url);
      const focused = await open.focus();
      return url === "/" ? focused : focused.navigate(url).catch(() => focused);
    }),
  );
});

serwist.addEventListeners();
