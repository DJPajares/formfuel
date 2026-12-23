import type { Session } from "@supabase/supabase-js";
import * as Network from "expo-network";
import { AppState } from "react-native";
import { api, as } from "./api";
import { outbox } from "./db";
import type { Send } from "./outbox";
import { currentSession } from "./supabase";

// Sends the outbox to the idempotent `POST /sync` (PRD §20.1): after each write, when the phone
// is back online and when the app returns to the screen. Failures back off with jitter.

const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;
const TIMEOUT_MS = 20_000;

let inFlight: Promise<boolean> | null = null;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Set while the sync screen is up: it hears about each try, and only then are tries repeated. */
let onChange: (() => void) | null = null;

const sendAs =
  (session: Session): Send =>
  async (records) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const { headers } = as(session);
      const res = await api.sync.$post(
        { json: { records } },
        { headers, init: { signal: controller.signal } },
      );
      if (!res.ok) throw new Error("sync_failed");
      return (await res.json()).results;
    } finally {
      clearTimeout(timeout);
    }
  };

async function send(): Promise<boolean> {
  try {
    const session = await currentSession();
    if (!session) throw new Error("no_session");
    await outbox.flush(session.user.id, sendAs(session));
    outbox.dropDeleted(session.user.id);
    failures = 0;
    return true;
  } catch {
    if (!onChange) return false;
    failures += 1;
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (failures - 1));
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), delay / 2 + Math.random() * (delay / 2));
    return false;
  }
}

/** Sends everything pending now. Resolves true once the server has answered for all of it. */
export function syncNow(): Promise<boolean> {
  clearTimeout(timer);
  // `flush` reads the queue again before it ends, so a run already going picks up new writes.
  inFlight ??= send().finally(() => {
    inFlight = null;
    onChange?.();
  });
  return inFlight;
}

/** Keeps syncing while the app runs. Calls back after each try. Returns a cleanup. */
export function startSync(changed: () => void): () => void {
  onChange = changed;
  const network = Network.addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable) void syncNow();
  });
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") void syncNow();
  });
  void syncNow();
  return () => {
    network.remove();
    appState.remove();
    clearTimeout(timer);
    onChange = null;
  };
}
