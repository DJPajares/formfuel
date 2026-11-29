/// <reference lib="webworker" />
// Service worker source, bundled by the Serwist route handler (app/serwist/[path]/route.ts).
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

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

// The rest-timer spike (#6) shows its alert through the service worker; tapping it opens the app.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      return open ? open.focus() : self.clients.openWindow("/");
    }),
  );
});

serwist.addEventListeners();
