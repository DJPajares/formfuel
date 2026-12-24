import { IntlMessageFormat } from "intl-messageformat";
import messages from "../messages/en.json" with { type: "json" };
import type { InboxEventRecord, Store } from "./store";

// Alerts for a closed app (ADR 0005): new inbox activity, sent through Expo's push service, which
// hands it to Google or Apple. They show on a lock screen and pass through other companies, so
// they never say that a note is a pain flag, and carry no ids, workout names or note text.

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  channelId: "updates";
  priority: "high";
  sound: "default";
  /** Where a tap goes; the app reads the rest from its inbox. */
  data: { open: "inbox" };
}

/** Sends the messages and returns the tokens of phones that no longer take them. */
export type PushSender = (messages: PushMessage[]) => Promise<string[]>;

const MINUTE = 60_000;
/** Adding workouts one by one is one alert, not one for each. */
const SCHEDULING_PAUSE_MS = 30 * MINUTE;
/** Older activity isn't news, such as after alerts were broken for a while. */
const NEWS_MS = 24 * 60 * MINUTE;
const EVENTS_MAX = 100;
/** More than this at once becomes one line. */
const LINES_MAX = 3;
const CLAIM_TRIES = 3;

const say = (key: keyof typeof messages.Push, count = 0) =>
  String(new IntlMessageFormat(messages.Push[key], "en").format({ count }));

/** What to say about the activity after `after`. `events` also has what came shortly before it. */
export function pushLines(
  events: readonly InboxEventRecord[],
  after: Date,
): { title: string; body: string }[] {
  const groups = new Map<
    string,
    { name: string; kind: Exclude<InboxEventRecord["kind"], "painFlag">; count: number }
  >();
  for (const event of events) {
    if (event.at <= after) continue;
    const { personId, personName } = event;
    if (
      event.kind === "workoutsScheduled" &&
      events.some(
        (other) =>
          other.kind === "workoutsScheduled" &&
          other.personId === personId &&
          other.at <= after &&
          event.at.getTime() - other.at.getTime() < SCHEDULING_PAUSE_MS,
      )
    ) {
      continue;
    }
    const kind = event.kind === "painFlag" ? "note" : event.kind;
    const key = `${kind}:${personId}`;
    const group = groups.get(key) ?? { name: personName || say("someone"), kind, count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  const lines = [...groups.values()];
  if (lines.length > LINES_MAX) {
    const count = lines.reduce((sum, line) => sum + line.count, 0);
    return [{ title: say("manyTitle"), body: say("many", count) }];
  }
  return lines.map(({ name, kind, count }) => ({ title: name, body: say(kind, count) }));
}

/** Sends each person's new inbox activity to their phones, once per phone. */
export async function sendAlerts(
  store: Store,
  send: PushSender,
  userIds: readonly string[],
  now: Date,
): Promise<void> {
  const outgoing: PushMessage[] = [];
  for (const userId of new Set(userIds)) outgoing.push(...(await claimAlerts(store, userId, now)));
  if (outgoing.length === 0) return;
  await store.dropPushDevices(await send(outgoing), now);
}

async function claimAlerts(store: Store, userId: string, now: Date): Promise<PushMessage[]> {
  const outgoing: PushMessage[] = [];
  let devices = await store.listPushDevices(userId);
  for (let tries = 0; devices.length > 0 && tries < CLAIM_TRIES; tries += 1) {
    const news = now.getTime() - NEWS_MS;
    const from = Math.max(news, Math.min(...devices.map((d) => d.notifiedAt.getTime())));
    const [events, seenAt] = await Promise.all([
      store.inboxEvents(userId, new Date(from - SCHEDULING_PAUSE_MS), EVENTS_MAX),
      store.inboxSeenAt(userId),
    ]);
    const newest = events[0]?.at;
    if (!newest) return outgoing;
    const taken = new Set<string>();
    for (const { token, notifiedAt } of devices) {
      // Another request may be sending the same activity: only one moves the mark.
      if (newest <= notifiedAt || (await store.claimPush(userId, token, notifiedAt, newest))) {
        taken.add(token);
        // What they already read in the app isn't news either.
        const after = new Date(Math.max(notifiedAt.getTime(), seenAt?.getTime() ?? 0, news));
        for (const line of pushLines(events, after)) {
          outgoing.push({
            to: token,
            ...line,
            channelId: "updates",
            priority: "high",
            sound: "default",
            data: { open: "inbox" },
          });
        }
      }
    }
    // The request that won may have looked before the newest activity was stored.
    if (taken.size === devices.length) return outgoing;
    devices = (await store.listPushDevices(userId)).filter((d) => !taken.has(d.token));
  }
  return outgoing;
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push";
const MESSAGES_PER_REQUEST = 100;
const RETRY_AFTER_MS = [1000, 4000];
/** Expo has the phone company's answer within seconds, mostly. */
const RECEIPTS_AFTER_MS = 10_000;

interface Outcome {
  status?: string;
  id?: string;
  details?: { error?: string };
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Expo's push service. It logs only error codes: never tokens, names or text. */
export function expoPush({ fetch: ask = fetch, wait = pause } = {}): PushSender {
  async function post<T>(path: "send" | "getReceipts", body: unknown): Promise<T | null> {
    for (let tries = 0; ; tries += 1) {
      const res = await ask(`${EXPO_PUSH_URL}/${path}`, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null);
      if (res?.ok) return ((await res.json()) as { data?: T }).data ?? null;
      const again = !res || res.status === 429 || res.status >= 500;
      const delay = RETRY_AFTER_MS[tries];
      if (!again || delay === undefined) {
        console.error(JSON.stringify({ push: path, status: res?.status ?? "unreachable" }));
        return null;
      }
      await wait(delay);
    }
  }

  return async (outgoing) => {
    const gone = new Set<string>();
    const note = (outcome: Outcome | undefined, token: string) => {
      if (outcome?.status !== "error") return;
      const error = outcome.details?.error ?? "unknown";
      if (error === "DeviceNotRegistered") gone.add(token);
      else console.error(JSON.stringify({ push: "refused", error }));
    };
    const receipts = new Map<string, string>();
    for (let i = 0; i < outgoing.length; i += MESSAGES_PER_REQUEST) {
      const batch = outgoing.slice(i, i + MESSAGES_PER_REQUEST);
      const tickets = await post<Outcome[]>("send", batch);
      batch.forEach(({ to }, index) => {
        const ticket = tickets?.[index];
        note(ticket, to);
        if (ticket?.id) receipts.set(ticket.id, to);
      });
    }
    if (receipts.size > 0) {
      await wait(RECEIPTS_AFTER_MS);
      const answers = await post<Record<string, Outcome>>("getReceipts", {
        ids: [...receipts.keys()],
      });
      for (const [id, token] of receipts) note(answers?.[id], token);
    }
    return [...gone];
  };
}
