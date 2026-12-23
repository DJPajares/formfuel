import type { Session } from "@supabase/supabase-js";
import * as Network from "expo-network";
import { AppState } from "react-native";
import { api, as } from "./api";
import { outbox } from "./db";
import type { Send } from "./outbox";
import { currentSession, onTokenRenewed } from "./supabase";

// Sends the outbox to the idempotent `POST /sync` (PRD §20.1): after each write, when the phone
// is back online and when the app returns to the screen. Failures back off with jitter.

const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

let inFlight: { clientId: string; run: Promise<boolean> } | null = null;
let failures = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Whose sync screen is up. It hears about each try, and only then are failed tries repeated. */
let active: { clientId: string; changed: () => void } | null = null;

const sendAs =
  (session: Session): Send =>
  async (records) => {
    const res = await api.sync.$post({ json: { records } }, as(session));
    if (!res.ok) throw new Error("sync_failed");
    return (await res.json()).results;
  };

async function send(clientId: string): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== clientId) throw new Error("no_session");
    await outbox.flush(clientId, sendAs(session));
    outbox.dropDeleted(clientId);
    failures = 0;
    return true;
  } catch {
    if (active?.clientId !== clientId) return false;
    failures += 1;
    const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** (failures - 1));
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(clientId), delay / 2 + Math.random() * (delay / 2));
    return false;
  }
}

/** Sends everything the person has pending. True once the server has answered for all of it. */
export async function syncNow(clientId: string): Promise<boolean> {
  // A run for someone who has just signed out sends only their records: wait for it, then start.
  if (inFlight && inFlight.clientId !== clientId) {
    await inFlight.run;
    return syncNow(clientId);
  }
  // `flush` reads the queue again before it ends, so a run already going picks up new writes.
  if (!inFlight) {
    clearTimeout(timer);
    const run = send(clientId).finally(() => {
      inFlight = null;
      if (active?.clientId === clientId) active.changed();
    });
    inFlight = { clientId, run };
  }
  return inFlight.run;
}

/** Keeps the person's records syncing. Calls back after each try. Returns a cleanup. */
export function startSync(clientId: string, changed: () => void): () => void {
  active = { clientId, changed };
  const restart = () => {
    failures = 0;
    void syncNow(clientId);
  };
  // Android repeats this event while online, so only going from offline to online counts.
  let online = true;
  const network = Network.addNetworkStateListener(({ isInternetReachable }) => {
    if (isInternetReachable && !online) restart();
    online = isInternetReachable ?? false;
  });
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") restart();
  });
  // Back online with an expired token, the first try can fail until Supabase renews the token.
  const stopRenewals = onTokenRenewed(restart);
  restart();
  return () => {
    network.remove();
    appState.remove();
    stopRenewals();
    clearTimeout(timer);
    active = null;
  };
}
