// A system notification when rest ends while live mode isn't on screen: the app is in the
// background, the tab is hidden, or the workout was left open for another page. The service worker
// keeps the timer (app/sw.ts), because a hidden page's timers are throttled or frozen. A page timer
// backs it up for rests longer than a browser lets a service worker wait. Both ask the service
// worker, which shows at most one notification per rest and none when the workout is on screen.
//
// On iPhone nothing runs while the app is in the background or the screen is locked, so there the
// notification only shows when another FormFuel page is open; live mode keeps the screen on and
// alerts in the app (lib/rest-alert.ts).

/** The message the page sends; app/sw.ts reads the same shape. */
export interface RestNotifyMessage {
  type: "rest-notify";
  /** "schedule" sets the service worker's timer, "due" asks it to notify now (the page's backup). */
  when: "schedule" | "due";
  sessionId: string;
  endsAt: number;
  title: string;
  body: string;
  /** The live workout's path (and query), opened when the notification is tapped. */
  url: string;
}

const ASKED_KEY = "formfuel:rest-notify-asked";

let backup: number | undefined;

const supported = () =>
  typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;

/** True while the device hasn't answered, and the app hasn't offered yet on this device. */
export function shouldOfferRestNotifications(): boolean {
  if (!supported() || Notification.permission !== "default") return false;
  try {
    return localStorage.getItem(ASKED_KEY) === null;
  } catch {
    return false;
  }
}

/** Remembers the offer was made, so it shows once per device. */
export function markRestNotificationsOffered(): void {
  try {
    localStorage.setItem(ASKED_KEY, "1");
  } catch {
    // Private mode: the offer may show again next time.
  }
}

/** Call from a tap. Resolves true when notifications are allowed. */
export async function requestRestNotifications(): Promise<boolean> {
  if (!supported()) return false;
  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

async function post(message: RestNotifyMessage): Promise<void> {
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    registration?.active?.postMessage(message);
  } catch {
    // No service worker (development, or not installed yet): the in-app alarm still shows.
  }
}

/**
 * Sets up the notification for a rest. Calling again (more time added, the next set changed)
 * replaces it; a rest that was skipped, changed or finished is checked again when it's due, so
 * nothing needs cancelling.
 */
export function scheduleRestNotification(details: Omit<RestNotifyMessage, "type" | "when">): void {
  if (!supported() || Notification.permission !== "granted") return;
  void post({ type: "rest-notify", when: "schedule", ...details });
  window.clearTimeout(backup);
  backup = window.setTimeout(
    () => void post({ type: "rest-notify", when: "due", ...details }),
    Math.max(0, details.endsAt - Date.now()),
  );
}
