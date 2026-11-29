"use client";

// PWA spike (#6): measures what live mode needs on iPhone and Android. Throwaway, dev-only, so
// its text is not in the message catalogs (next-intl lands in #9). Not the real live mode (#18).

import { uuidv7 } from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { spikeDb } from "./spike-db";

const TIMER_KEY = "formfuel-spike-timer";
const EXERCISES = ["Back squat", "Bench press", "Romanian deadlift", "Pull-up"] as const;

interface StoredTimer {
  startedAt: number;
  endAt: number;
}

const noopSubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
function useOnline() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

function readTimer(): StoredTimer | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    return raw ? (JSON.parse(raw) as StoredTimer) : null;
  } catch {
    return null;
  }
}

function logEvent(kind: string, detail: string) {
  void spikeDb.events.add({ id: uuidv7(), at: Date.now(), kind, detail });
}

function capabilities() {
  const nav = navigator as Navigator & { standalone?: boolean };
  return {
    standalone: window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true,
    serviceWorker: "serviceWorker" in navigator,
    swControlled: Boolean(navigator.serviceWorker?.controller),
    indexedDB: "indexedDB" in window,
    storagePersist: Boolean(navigator.storage?.persist),
    vibration: typeof navigator.vibrate === "function",
    notification: "Notification" in window,
    notificationPermission: "Notification" in window ? Notification.permission : "unsupported",
    push: "PushManager" in window,
    wakeLock: "wakeLock" in navigator,
    backgroundSync: "SyncManager" in window,
    audioContext: "AudioContext" in window,
    badging: "setAppBadge" in navigator,
    notificationTriggers: "Notification" in window && "showTrigger" in Notification.prototype,
    userAgent: navigator.userAgent,
  };
}

function formatClock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatTime(at: number) {
  return new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

async function askNotifications() {
  const result = await Notification.requestPermission();
  logEvent("notification-permission", result);
}

export function SpikeLab() {
  const isClient = useIsClient();
  const online = useOnline();
  // oxlint-disable-next-line unicorn/no-array-reverse -- a Dexie query, not an array
  const sets = useLiveQuery(() => spikeDb.sets.orderBy("completedAt").reverse().toArray(), []);
  // oxlint-disable-next-line unicorn/no-array-reverse -- a Dexie query, not an array
  const events = useLiveQuery(() => spikeDb.events.orderBy("at").reverse().limit(50).toArray(), []);

  const [timer, setTimer] = useState<StoredTimer | null>(null);
  const [now, setNow] = useState(0);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const [reportText, setReportText] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const wantWakeLock = useRef(false);

  const requestWakeLock = useCallback(async () => {
    try {
      const sentinel = await navigator.wakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockOn(true);
      sentinel.addEventListener("release", () => {
        setWakeLockOn(false);
        logEvent("wake-lock", "released");
      });
      logEvent("wake-lock", "acquired");
    } catch (error) {
      setWakeLockOn(false);
      logEvent("wake-lock", `error ${(error as Error).name}`);
    }
  }, []);

  // Restore a running timer after reload, record page lifecycle changes, and tick the clock.
  useEffect(() => {
    const restored = readTimer();
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 250);
    queueMicrotask(() => {
      if (restored) setTimer(restored);
      tick();
    });
    logEvent("page", `loaded (${capabilities().standalone ? "installed" : "browser"})`);
    void navigator.storage?.persisted?.().then(setPersisted);

    const onVisibility = () => {
      logEvent("visibility", document.visibilityState);
      if (document.visibilityState === "visible" && wantWakeLock.current) void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [requestWakeLock]);

  const fireAlert = useCallback(async (endAt: number) => {
    const firedAt = Date.now();
    const parts: string[] = [`late by ${firedAt - endAt} ms`, document.visibilityState];

    if (typeof navigator.vibrate === "function") {
      parts.push(`vibrate:${navigator.vibrate([300, 150, 300])}`);
    } else {
      parts.push("vibrate:unsupported");
    }

    const ctx = audioRef.current;
    if (ctx) {
      try {
        await ctx.resume();
        for (let i = 0; i < 3; i++) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 880;
          gain.gain.value = 0.2;
          osc.connect(gain).connect(ctx.destination);
          const start = ctx.currentTime + i * 0.35;
          osc.start(start);
          osc.stop(start + 0.2);
        }
        parts.push(`audio:${ctx.state}`);
      } catch (error) {
        parts.push(`audio:error ${(error as Error).name}`);
      }
    } else {
      parts.push("audio:not unlocked");
    }

    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration) {
          await registration.showNotification("Rest over", {
            body: "Time for your next set.",
            tag: "rest-timer",
          });
          parts.push("notification:shown");
        } else {
          parts.push("notification:no service worker");
        }
      } catch (error) {
        parts.push(`notification:error ${(error as Error).name}`);
      }
    } else {
      parts.push("notification:not permitted");
    }

    logEvent("timer-zero", parts.join(" · "));
  }, []);

  // Fire the alert once when the stored end time passes, however late the page wakes up.
  useEffect(() => {
    if (!timer || now < timer.endAt) return;
    localStorage.removeItem(TIMER_KEY);
    queueMicrotask(() => setTimer(null));
    void fireAlert(timer.endAt);
  }, [now, timer, fireAlert]);

  const startTimer = (seconds: number) => {
    // Unlock audio inside the tap, since browsers block sound that a gesture didn't start.
    if (!audioRef.current && "AudioContext" in window) audioRef.current = new AudioContext();
    void audioRef.current?.resume();
    const startedAt = Date.now();
    const next = { startedAt, endAt: startedAt + seconds * 1000 };
    localStorage.setItem(TIMER_KEY, JSON.stringify(next));
    setTimer(next);
    logEvent("timer-start", `${seconds} s, ends ${formatTime(next.endAt)}`);
  };

  const cancelTimer = () => {
    localStorage.removeItem(TIMER_KEY);
    setTimer(null);
    logEvent("timer-cancel", "");
  };

  const logSet = () => {
    const count = sets?.length ?? 0;
    void spikeDb.sets.add({
      id: uuidv7(),
      exercise: EXERCISES[count % EXERCISES.length] ?? "Back squat",
      reps: 8,
      loadKg: 60 + (count % 4) * 2.5,
      completedAt: Date.now(),
    });
  };

  const toggleWakeLock = () => {
    if (wakeLockOn) {
      wantWakeLock.current = false;
      void wakeLockRef.current?.release();
    } else {
      wantWakeLock.current = true;
      void requestWakeLock();
    }
  };

  const askPersist = async () => {
    const result = (await navigator.storage?.persist?.()) ?? false;
    setPersisted(result);
    logEvent("storage-persist", String(result));
  };

  const copyResults = async () => {
    const report = {
      capabilities: capabilities(),
      persisted,
      setCount: sets?.length ?? 0,
      events: (events ?? []).map((e) => ({
        ...e,
        at: new Date(e.at).toISOString(),
        id: undefined,
      })),
    };
    const text = JSON.stringify(report, null, 2);
    // Always show the report too, so it can be selected by hand if the clipboard refuses.
    setReportText(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch (error) {
      logEvent("copy-results", `error ${(error as Error).name}`);
    }
  };

  // Two taps, so a stray tap can't wipe the evidence before it's copied.
  const clearAll = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    await Promise.all([spikeDb.sets.clear(), spikeDb.events.clear()]);
    setConfirmClear(false);
    setCopied(false);
    setReportText(null);
  };

  const caps = isClient ? capabilities() : null;
  const remaining = timer ? timer.endAt - now : 0;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-4 pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">PWA spike</h1>
        <p className="text-muted-foreground text-sm">
          {online ? "Online" : "Offline: saved on this device"} ·{" "}
          {caps ? (caps.standalone ? "Installed app" : "In the browser") : "…"} ·{" "}
          {caps?.swControlled ? "Service worker active" : "No service worker yet"}
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <section
          className="bg-card flex flex-col gap-3 rounded-xl border p-4"
          aria-labelledby="timer-h"
        >
          <h2 id="timer-h" className="font-medium">
            Rest timer
          </h2>
          <p
            className="text-center text-6xl font-semibold tabular-nums"
            role="timer"
            aria-live="off"
          >
            {formatClock(remaining)}
          </p>
          <p className="text-muted-foreground text-center text-sm">
            {timer ? `Ends at ${formatTime(timer.endAt)}` : "Start a timer, then lock the phone."}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Button className="h-12" onClick={() => startTimer(15)}>
              15 s
            </Button>
            <Button className="h-12" onClick={() => startTimer(60)}>
              60 s
            </Button>
            <Button className="h-12" variant="outline" onClick={cancelTimer} disabled={!timer}>
              Cancel
            </Button>
          </div>
        </section>

        <section
          className="bg-card flex flex-col gap-3 rounded-xl border p-4"
          aria-labelledby="sets-h"
        >
          <h2 id="sets-h" className="font-medium">
            Offline set log
          </h2>
          <Button className="h-12" onClick={logSet}>
            Log a set
          </Button>
          <p className="text-muted-foreground text-sm">
            {sets?.length ?? 0} sets in IndexedDB. Log some in airplane mode, close the app, reopen.
          </p>
          <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto text-sm tabular-nums">
            {(sets ?? []).map((set) => (
              <li key={set.id} className="flex justify-between gap-2">
                <span>{set.exercise}</span>
                <span>
                  {set.reps} × {set.loadKg} kg · {formatTime(set.completedAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="bg-card flex flex-col gap-3 rounded-xl border p-4"
          aria-labelledby="perm-h"
        >
          <h2 id="perm-h" className="font-medium">
            Permissions and wake lock
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
            <Button
              className="h-12"
              variant="outline"
              onClick={askNotifications}
              disabled={!caps?.notification}
            >
              Allow notifications
            </Button>
            <Button className="h-12" variant="outline" onClick={askPersist}>
              Keep data ({persisted === null ? "?" : persisted ? "kept" : "not kept"})
            </Button>
            <Button
              className="h-12"
              variant={wakeLockOn ? "default" : "outline"}
              onClick={toggleWakeLock}
              disabled={!caps?.wakeLock}
              aria-pressed={wakeLockOn}
            >
              {wakeLockOn ? "Screen stays on" : "Keep screen on"}
            </Button>
            <Button className="h-12" variant="outline" onClick={copyResults}>
              {copied ? "Results copied" : "Copy results"}
            </Button>
          </div>
        </section>

        <section
          className="bg-card flex flex-col gap-3 rounded-xl border p-4 md:col-span-2 lg:col-span-1"
          aria-labelledby="caps-h"
        >
          <h2 id="caps-h" className="font-medium">
            What this device supports
          </h2>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
            {caps &&
              Object.entries(caps)
                .filter(([key]) => key !== "userAgent")
                .map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt className="text-muted-foreground">{key}</dt>
                    <dd className="text-right">{String(value)}</dd>
                  </div>
                ))}
          </dl>
        </section>

        <section
          className="bg-card flex flex-col gap-3 rounded-xl border p-4 md:col-span-2"
          aria-labelledby="events-h"
        >
          <h2 id="events-h" className="font-medium">
            Event log
          </h2>
          <ol className="flex max-h-72 flex-col gap-1 overflow-y-auto font-mono text-xs">
            {(events ?? []).map((event) => (
              <li key={event.id}>
                {formatTime(event.at)} {event.kind} {event.detail}
              </li>
            ))}
          </ol>
          {reportText && (
            <pre className="bg-muted max-h-72 overflow-auto rounded-lg p-3 text-xs select-all">
              {reportText}
            </pre>
          )}
          <Button
            className="h-12 self-start"
            variant={confirmClear ? "destructive" : "outline"}
            onClick={clearAll}
            onBlur={() => setConfirmClear(false)}
          >
            {confirmClear ? "Tap again to clear sets and log" : "Clear all"}
          </Button>
        </section>
      </div>
    </main>
  );
}
