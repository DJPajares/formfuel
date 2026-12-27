import { weekOf } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { isSolo, useAccount } from "./account";
import { api, as } from "./api";
import { readSaved } from "./saved";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";
import { useToday } from "./use-today";

// The coach's clients (PRD §13). Only the list is kept on the phone, to open at once. A client's
// own records, such as their pain flags and readiness, are asked for each time and never kept.

const loadDigest = (session: Session, clientId: string, date: string) =>
  api.clients[":clientId"].digest.$get(
    { param: { clientId }, query: { week: weekOf(date).start, date } },
    as(session),
  );

const loadLastDate = async (session: Session, clientId: string) => {
  const res = await api.clients[":clientId"].sessions.$get(
    { param: { clientId }, query: {} },
    as(session),
  );
  if (!res.ok) throw new Error("sessions_failed");
  return (await res.json()).sessions[0]?.localDate ?? null;
};

/** A solo coach's own entry (PRD §19), worked out like a client's, but without their own pain flags. */
const loadSelf = async (session: Session, clientId: string, date: string) => {
  const [res, lastSessionDate] = await Promise.all([
    loadDigest(session, clientId, date),
    loadLastDate(session, clientId),
  ]);
  if (!res.ok) throw new Error("digest_failed");
  const { completed, target, foodLogDays } = await res.json();
  return {
    clientId,
    self: true,
    name: null,
    since: null,
    // Your own entry is never one that needs you.
    hasPlan: true,
    calendar: null,
    week: { completed, target },
    lastSessionDate,
    foodLogDays,
    openPainFlags: 0,
  };
};

const loadClients = async (session: Session, solo: boolean, date: string) => {
  const [listed, active, self] = await Promise.all([
    api.coach.clients.$get({}, as(session)),
    api.coach.clients.activity.$get({ query: { date } }, as(session)),
    solo ? loadSelf(session, session.user.id, date) : null,
  ]);
  if (!listed.ok || !active.ok) throw new Error("clients_failed");
  const activity = new Map((await active.json()).map((entry) => [entry.clientId, entry]));
  const clients = (await listed.json()).flatMap((client) => {
    const entry = activity.get(client.clientId);
    // Accepted between the two answers: the next refresh has both.
    return entry ? [{ ...entry, ...client, self: false }] : [];
  });
  return { weekStart: weekOf(date).start, clients: self ? [self, ...clients] : clients };
};
type Roster = Awaited<ReturnType<typeof loadClients>>;
export type RosterClient = Roster["clients"][number];

/** A client as the list last had them. */
export const savedClient = (accountId: string, clientId: string) =>
  readSaved<Roster>("clients", accountId)?.clients.find((client) => client.clientId === clientId);

/** Whether a client reached their week's target. */
export const hitTarget = ({ week }: RosterClient) =>
  week.target !== null && week.completed >= week.target;

export function useClients() {
  const { account, me } = useAccount();
  const today = useToday();
  const solo = me.data !== undefined && isSolo(me.data);
  const load = useCallback((session: Session) => loadClients(session, solo, today), [solo, today]);
  const { data, failed, refresh, renew } = useAnswer("clients", account.id, load);
  // Also on coming back from a client, whose pain flags may have been acknowledged.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  return {
    clients: data?.clients,
    /** False for a copy saved in an earlier week: it can't tell this week's sessions. */
    current: data?.weekStart === weekOf(today).start,
    failed,
    refresh,
    renew,
  };
}

/** Everything a client's page shows, or null when they aren't this coach's client anymore. */
const loadClient = async (session: Session, clientId: string, date: string) => {
  const self = clientId === session.user.id;
  const param = { clientId };
  const query = { date };
  const to = as(session);
  const [listed, digest, assigned, targets, flagged] = await Promise.all([
    self ? null : api.coach.clients.$get({}, to),
    loadDigest(session, clientId, date),
    api.clients[":clientId"].assignment.$get({ param, query }, to),
    api.clients[":clientId"].nutrition.targets.$get({ param, query }, to),
    self ? null : api.clients[":clientId"]["pain-flags"].$get({ param }, to),
  ]);
  if ([listed, digest, assigned, targets, flagged].some((res) => res?.status === 403)) return null;
  if (!digest.ok || !assigned.ok || !targets.ok || listed?.ok === false || flagged?.ok === false) {
    throw new Error("client_failed");
  }
  const client = listed && (await listed.json()).find((entry) => entry.clientId === clientId);
  if (!client && !self) return null;
  return {
    name: client?.name ?? null,
    since: client?.since ?? null,
    /** The day it was asked for: what it says of today holds only then. */
    date,
    week: await digest.json(),
    plan: (await assigned.json()).assignment,
    targets: await targets.json(),
    flags: flagged ? (await flagged.json()).flags : [],
  };
};
export type ClientPage = NonNullable<Awaited<ReturnType<typeof loadClient>>>;
export type PainFlag = ClientPage["flags"][number];

/** Marks pain flags as seen by the coach (PRD §15). It throws when that can't be saved. */
function useAcknowledge(
  clientId: string,
  { refresh, renew }: { refresh: () => Promise<void>; renew: () => Promise<void> },
) {
  const { account } = useAccount();
  /** Acknowledged here: an answer already on its way may still have them. */
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());

  function setReviewed(noteId: string, reviewed: boolean) {
    setSeen(
      (prev) =>
        new Set([...[...prev].filter((id) => id !== noteId), ...(reviewed ? [noteId] : [])]),
    );
    // The last answer may have been without it.
    if (!reviewed) void renew();
  }

  async function acknowledge(noteId: string) {
    const session = await currentSession();
    if (session?.user.id !== account.id) throw new Error("no_session");
    const res = await api.clients[":clientId"].notes[":noteId"].acknowledge.$post(
      { param: { clientId, noteId } },
      as(session),
    );
    // Coaching ended: the page finds out and shows nothing of theirs.
    if (res.status === 403) await refresh();
    // 404: the client removed it meanwhile, so it isn't open either.
    if (!res.ok && res.status !== 404) throw new Error("acknowledge_failed");
    setReviewed(noteId, true);
  }
  return { seen, acknowledge, setReviewed };
}

export function useClient(clientId: string) {
  const { account } = useAccount();
  const today = useToday();
  const load = useCallback(
    (session: Session) => loadClient(session, clientId, today),
    [clientId, today],
  );
  const answer = useAnswer(null, account.id, load);
  const { refresh } = answer;
  // Also on coming back from their calendar, where the plan may have changed.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  const { seen, acknowledge, setReviewed } = useAcknowledge(clientId, answer);
  return {
    ...answer,
    flags: (answer.data?.flags ?? []).filter((flag) => !seen.has(flag.id)),
    acknowledge,
    /** For a flag the coach answered, or whose answer they took back. */
    setReviewed,
  };
}

/** One week of a client, and its pain flags still to review. Null: not this coach's client anymore. */
const loadWeek = async (session: Session, clientId: string, week: string, date: string) => {
  const param = { clientId };
  const [digest, flagged] = await Promise.all([
    api.clients[":clientId"].digest.$get({ param, query: { week, date } }, as(session)),
    clientId === session.user.id
      ? null
      : api.clients[":clientId"]["pain-flags"].$get({ param }, as(session)),
  ]);
  if (digest.status === 403 || flagged?.status === 403) return null;
  if (!digest.ok || flagged?.ok === false) throw new Error("week_failed");
  const found = await digest.json();
  const flags = flagged ? (await flagged.json()).flags : [];
  return {
    ...found,
    flags: flags.filter(
      ({ localDate }) => localDate >= found.weekStart && localDate <= found.weekEnd,
    ),
  };
};
export type ClientDigest = NonNullable<Awaited<ReturnType<typeof loadWeek>>>;

export function useClientWeek(clientId: string, week: string) {
  const { account } = useAccount();
  const today = useToday();
  const load = useCallback(
    (session: Session) => loadWeek(session, clientId, week, today),
    [clientId, week, today],
  );
  const { data, ...answer } = useAnswer(null, account.id, load);
  const { seen, acknowledge, setReviewed } = useAcknowledge(clientId, answer);
  return {
    ...answer,
    // Another week's answer stays until this one's arrives.
    data:
      data?.weekStart === week
        ? { ...data, flags: data.flags.filter((flag) => !seen.has(flag.id)) }
        : data && undefined,
    acknowledge,
    setReviewed,
  };
}

/** A single-use link for a new client (PRD §14.1), "full" when the coach's plan has no room (§14.3), or
 * null when it couldn't be made. */
export async function createInvite(accountId: string, name: string) {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return null;
    const clientName = name.trim();
    const res = await api.invites.$post({ json: clientName ? { clientName } : {} }, as(session));
    if (res.status === 409) return "full";
    return res.status === 201 ? await res.json() : null;
  } catch {
    return null;
  }
}
export type Invite = Exclude<Awaited<ReturnType<typeof createInvite>>, "full" | null>;

/** Ends coaching a client, who keeps their history. False when it couldn't be done. */
export async function endCoaching(accountId: string, clientId: string): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return false;
    const res = await api.coach.clients[":clientId"].$delete({ param: { clientId } }, as(session));
    // 403: already not this coach's client, ended elsewhere.
    return res.ok || res.status === 403;
  } catch {
    return false;
  }
}
