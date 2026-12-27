import {
  addDays,
  type IsoWeekday,
  monthOf,
  planFill,
  planTrainingWeekdays,
  repeatFill,
  repeatRange,
  SCHEDULE_RANGE_MAX_DAYS,
  type ScheduledEntry,
  toLocalDateString,
} from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import { savedClient } from "./clients";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// A client's calendar as their coach plans it (PRD §8.3). It needs a connection: nothing here is
// kept on the phone, and a change shows once the server has it.

/** Null when they aren't this coach's client anymore. */
const loadMonth = async (session: Session, clientId: string, month: string) => {
  const { from, to } = monthOf(month);
  const known = clientId === session.user.id || savedClient(session.user.id, clientId);
  const [res, listed] = await Promise.all([
    api.clients[":clientId"].schedule.$get(
      { param: { clientId }, query: { from, to } },
      as(session),
    ),
    known ? null : api.coach.clients.$get({}, as(session)),
  ]);
  if (res.status === 403) return null;
  if (!res.ok || listed?.ok === false) throw new Error("schedule_failed");
  const { scheduleMode, entries } = await res.json();
  const client = listed
    ? (await listed.json()).find((entry) => entry.clientId === clientId)
    : savedClient(session.user.id, clientId);
  return {
    month,
    name: client?.name ?? null,
    /** They still follow a plan in rotation, from before the calendar: it has no dates. */
    rotation: scheduleMode === "rotation",
    entries: scheduleMode === "calendar" ? entries : [],
  };
};

/**
 * How a change went. `failed`: it may not have arrived. `locked`: the client has started the
 * workout, so it stays as it is. `refused`: the calendar changed meanwhile, or isn't theirs to plan.
 */
export type Outcome = "ok" | "failed" | "locked" | "full" | "refused";

export type NewEntry = { id: string; localDate: string; dayId?: string; title?: string };

type Send = (
  to: ReturnType<typeof as>,
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Sends a change as the signed-in person and says how it went. */
async function sendChange(accountId: string, send: Send, goneIsOk = false): Promise<Outcome> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return "failed";
    const res = await send(as(session));
    if (res.ok || (goneIsOk && res.status === 404)) return "ok";
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    const code = body?.error?.code;
    if (code === "session_locked") return "locked";
    if (code === "calendar_full") return "full";
    return res.status < 500 ? "refused" : "failed";
  } catch {
    // It may have arrived all the same.
    return "failed";
  }
}

/** Puts a dated workout on another day. A client can do so with their own too (PRD §8.3). */
export const sendMove = (
  accountId: string,
  clientId: string,
  scheduledId: string,
  localDate: string,
  /** For a client: the date it is on as far as they know, so their coach's change stays. */
  from?: string,
) =>
  sendChange(accountId, (to) =>
    api.clients[":clientId"].schedule[":scheduledId"].$patch(
      { param: { clientId, scheduledId }, json: { localDate, from } },
      to,
    ),
  );

export function useCalendar(clientId: string, month: string) {
  const { account, overview } = useAccount();
  const load = useCallback(
    (session: Session) => loadMonth(session, clientId, month),
    [clientId, month],
  );
  const { data, failed, refresh, renew } = useAnswer(null, account.id, load);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  /** Asks for the calendar again, and for their own Today, which it fills. */
  async function reload() {
    if (clientId === account.id) void overview.renew();
    await renew();
  }

  /** Sends a change, then shows the calendar as the server has it, also when it was refused. */
  async function change(
    send: Send,
    /** Already gone is as good as removed. */
    { goneIsOk = false } = {},
  ): Promise<Outcome> {
    const outcome = await sendChange(account.id, send, goneIsOk);
    await reload();
    return outcome;
  }

  const param = (scheduledId: string) => ({ param: { clientId, scheduledId } });
  return {
    /** The month asked for, undefined while it loads. */
    data: data === null || data?.month === month ? data : undefined,
    name: data?.name ?? null,
    failed,
    refresh,
    renew,
    add: (json: {
      entries: NewEntry[];
      replace?: { from: string; to: string };
      planId?: string;
      calendarTitle: string;
    }) =>
      change((to) =>
        api.clients[":clientId"].calendar.$post(
          { param: { clientId }, json: { ...json, localDate: toLocalDateString() } },
          to,
        ),
      ),
    move: async (entry: ScheduledEntry, localDate: string) => {
      const outcome = await sendMove(account.id, clientId, entry.id, localDate);
      await reload();
      return outcome;
    },
    remove: (entry: ScheduledEntry) =>
      change(
        (to) => api.clients[":clientId"].schedule[":scheduledId"].$delete(param(entry.id), to),
        { goneIsOk: true },
      ),
    /** Undoes `remove`: the same id puts it back as it was. */
    putBack: ({ id, localDate }: ScheduledEntry, dayId: string) =>
      change((to) =>
        api.clients[":clientId"].schedule.$post(
          { param: { clientId }, json: { entries: [{ id, dayId, localDate }] } },
          to,
        ),
      ),
  };
}
export type CalendarData = NonNullable<ReturnType<typeof useCalendar>["data"]>;

/** What a calendar's last weeks held, to repeat them; `lastDate` is null when nothing is on it. */
export function useLastWeeks(clientId: string) {
  const { account } = useAccount();
  const load = useCallback(
    async (session: Session) => {
      const listed = await api.clients[":clientId"].calendar.workouts.$get(
        { param: { clientId }, query: { date: toLocalDateString() } },
        as(session),
      );
      if (!listed.ok) throw new Error("workouts_failed");
      const { workouts, lastDate } = await listed.json();
      if (lastDate === null) return { lastDate, workouts, entries: [] };
      const res = await api.clients[":clientId"].schedule.$get(
        { param: { clientId }, query: repeatRange(lastDate) },
        as(session),
      );
      if (!res.ok) throw new Error("schedule_failed");
      return { lastDate, workouts, entries: (await res.json()).entries };
    },
    [clientId],
  );
  return useAnswer(null, account.id, load);
}

/** Every workout on the client's calendar, on any date, to add again. */
export function useCalendarWorkouts(clientId: string) {
  const { account } = useAccount();
  const load = useCallback(
    async (session: Session) => {
      const res = await api.clients[":clientId"].calendar.workouts.$get(
        { param: { clientId }, query: { date: toLocalDateString() } },
        as(session),
      );
      if (!res.ok) throw new Error("workouts_failed");
      return (await res.json()).workouts;
    },
    [clientId],
  );
  return useAnswer(null, account.id, load);
}

/** A plan's workouts, with the training days it suggests. */
export function usePlanDays(planId: string) {
  const { account } = useAccount();
  const load = useCallback(
    async (session: Session) => {
      const res = await api.plans[":id"].$get({ param: { id: planId } }, as(session));
      if (!res.ok) throw new Error("plan_failed");
      const plan = await res.json();
      return {
        days: plan.days.map(({ id, title }) => ({ dayId: id, title })),
        weekdays: planTrainingWeekdays({ ...plan, dayCount: plan.days.length }),
      };
    },
    [planId],
  );
  return useAnswer(null, account.id, load);
}

type Spread = { start: string; weekdays: IsoWeekday[]; repeats: number; days: readonly unknown[] };

/** The calendar's workouts on the dates a plan would cover, however far started ones push it. */
export async function loadAround(clientId: string, spread: Spread): Promise<ScheduledEntry[]> {
  const session = await currentSession();
  if (!session) throw new Error("no_session");
  const entries: ScheduledEntry[] = [];
  let from = spread.start;
  let end = repeatFill(spread).at(-1)?.localDate ?? null;
  while (end !== null && from <= end) {
    const to = addDays(from, SCHEDULE_RANGE_MAX_DAYS - 1);
    const res = await api.clients[":clientId"].schedule.$get(
      { param: { clientId }, query: { from, to } },
      as(session),
    );
    if (!res.ok) throw new Error("schedule_failed");
    const answer = await res.json();
    if (answer.scheduleMode !== "calendar") return [];
    entries.push(...answer.entries);
    from = addDays(to, 1);
    end = planFill({ ...spread, entries }).end;
  }
  return entries;
}
