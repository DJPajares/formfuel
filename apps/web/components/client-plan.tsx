"use client";

import {
  isScheduledLive,
  type ScheduleMode,
  scheduledWeek,
  toLocalDateString,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, ListChecks } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { SoloSetupLink, useIsSolo } from "@/components/solo-setup-link";
import { ErrorState, LoadingState } from "@/components/states";
import { api } from "@/lib/api";
import { db } from "@/lib/offline/db";
import { activeSession } from "@/lib/offline/workout";
import { entryRef, type ScheduledEntry } from "@/lib/schedule";
import { OVERVIEW_CACHE_PREFIX } from "@/lib/sign-out";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { saveWorkoutDays } from "@/lib/workout-day";

interface DaySummary {
  dayId: string;
  position: number;
  title: string;
  description: string | null;
  muscleTags: string[];
  estimatedMinutes: number;
}

interface Overview {
  planTitle: string;
  scheduleMode: ScheduleMode;
  dayCount: number;
  /** In calendar mode, today's first scheduled workout that isn't done; none on a rest day. */
  nextUp: DaySummary | null;
  days: DaySummary[];
  /** Rotation: sessions vs the weekly target. Calendar: done vs scheduled (null: none). */
  week: { weekStart: string; weekEnd: string; completed: number; target: number | null };
  /** Calendar mode (PRD §8.3): this week's and next week's workouts, and the first one after. */
  calendar: { entries: ScheduledEntry[]; next: ScheduledEntry | null } | null;
  /** The current block (PRD §8.5). Missing from a copy cached before programs existed. */
  block?: {
    startsOn: string | null;
    lengthWeeks: number | null;
    lengthSessions: number | null;
    end: string | null;
    completedSessions: number;
    next: { title: string } | null;
  };
}

/** The overview as Today and Plan show it, with the calendar workout Next up starts from. */
export interface ClientOverview extends Overview {
  nextUpScheduledId: string | null;
}

type Load<T = Overview> =
  { kind: "loading" } | { kind: "failed" } | { kind: "ready"; assignment: T | null };

// The last overview is kept on this device so Today and Plan open offline (PRD §20.1). It is keyed
// by user and removed on sign-out (lib/sign-out.ts).
function readCachedOverview(clientId: string): Overview | null | undefined {
  try {
    const raw = localStorage.getItem(`${OVERVIEW_CACHE_PREFIX}${clientId}`);
    if (raw === null) return undefined;
    const cached = JSON.parse(raw) as Partial<Overview> | null;
    // A copy saved before calendar mode existed is a rotation plan.
    return (
      cached && {
        ...(cached as Overview),
        scheduleMode: cached.scheduleMode ?? "rotation",
        calendar: cached.calendar ?? null,
      }
    );
  } catch {
    return undefined;
  }
}

/** Whether the schedule cached on this device has a workout on `localDate` (offline nutrition). */
export function cachedScheduledOn(clientId: string, localDate: string): boolean {
  const cached = readCachedOverview(clientId);
  return (cached?.calendar?.entries ?? []).some(
    (e) => e.localDate === localDate && (e.dayId !== null || e.doneDate !== null),
  );
}

function cacheOverview(clientId: string, overview: Overview | null): void {
  try {
    localStorage.setItem(`${OVERVIEW_CACHE_PREFIX}${clientId}`, JSON.stringify(overview));
  } catch {
    // Without storage, Today just needs the network.
  }
}

async function fetchOverview(clientId: string): Promise<Load> {
  try {
    const res = await api.clients[":clientId"].assignment.$get({
      param: { clientId },
      query: { date: toLocalDateString() },
    });
    if (res.ok) {
      const { assignment } = await res.json();
      cacheOverview(clientId, assignment);
      // The workouts saved on the device, so they open offline: in calendar mode the sessions
      // of this week and next (each date is its own session), else every day of the plan.
      if (assignment) {
        const dayIds = assignment.calendar
          ? [assignment.calendar.next, ...assignment.calendar.entries].flatMap((entry) =>
              entry?.dayId ? [entry.dayId] : [],
            )
          : assignment.days.map((day) => day.dayId);
        void saveWorkoutDays(clientId, [...new Set(dayIds)]);
      }
      return { kind: "ready", assignment };
    }
  } catch {
    // Offline or unreachable: fall back to the copy on this device.
  }
  const cached = readCachedOverview(clientId);
  return cached === undefined ? { kind: "failed" } : { kind: "ready", assignment: cached };
}

interface Finished {
  localDate: string;
  scheduledWorkoutId: string | null;
}

/** Workouts finished on this device that the server hasn't counted yet (offline or syncing). */
async function unsyncedFinished(clientId: string): Promise<Finished[]> {
  const items = await db.outbox
    .where({ clientId })
    .filter((item) => item.kind === "workoutSession")
    .toArray();
  const rows = await db.workoutSessions.bulkGet(items.map((item) => item.id));
  return rows.flatMap((row) =>
    row && row.completedAt !== null && row.deletedAt === null
      ? [{ localDate: row.localDate, scheduledWorkoutId: row.scheduledWorkoutId ?? null }]
      : [],
  );
}

/**
 * Calendar mode on this device's today (PRD §8.3): workouts finished here count as done before
 * they sync, and Next up and the week follow the cached schedule even offline, on a later day.
 */
function withCalendar(overview: Overview, unsynced: Finished[], today: string): ClientOverview {
  if (!overview.calendar) return { ...overview, nextUpScheduledId: null };
  const doneHere = new Map(
    unsynced.flatMap((f) => (f.scheduledWorkoutId ? [[f.scheduledWorkoutId, f.localDate]] : [])),
  );
  const entries = overview.calendar.entries
    .map((e) =>
      e.doneDate === null && doneHere.has(e.id) ? { ...e, doneDate: doneHere.get(e.id)! } : e,
    )
    .filter((e) => isScheduledLive(entryRef(e), today));
  const todays = entries.find((e) => e.localDate === today && e.doneDate === null);
  const nextUp = overview.days.find((day) => day.dayId === todays?.dayId) ?? null;
  const week = scheduledWeek({ today, entries: entries.map(entryRef) });
  return {
    ...overview,
    nextUp,
    nextUpScheduledId: nextUp ? todays!.id : null,
    week: { ...week, target: week.target === 0 ? null : week.target },
    calendar: { ...overview.calendar, entries },
  };
}

/** The signed-in client's active plan with Next up and this week's progress (PRD §8). */
export function useOverview(): [Load<ClientOverview>, () => void] {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  // Tagged with the client it belongs to, so a different account never sees another's plan.
  const [result, setResult] = useState<{ clientId: string; load: Load } | null>(null);
  const load: Load = result && result.clientId === clientId ? result.load : { kind: "loading" };
  const unsynced = useLiveQuery(
    async () => (clientId ? unsyncedFinished(clientId) : []),
    [clientId],
  );

  useEffect(() => {
    if (!clientId || load.kind !== "loading") return;
    let active = true;
    void fetchOverview(clientId).then((next) => {
      if (active) setResult({ clientId, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, load.kind]);

  // Once a finished workout syncs, fetch again so the week and Next up come from the server.
  const unsyncedCount = unsynced?.length;
  const lastUnsynced = useRef(unsyncedCount);
  useEffect(() => {
    const before = lastUnsynced.current;
    lastUnsynced.current = unsyncedCount;
    if (!clientId || before === undefined || unsyncedCount === undefined) return;
    if (unsyncedCount >= before) return;
    let active = true;
    void fetchOverview(clientId).then((next) => {
      if (active && next.kind === "ready") setResult({ clientId, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, unsyncedCount]);

  const activeClientRef = useRef(clientId);
  useEffect(() => {
    activeClientRef.current = clientId;
  }, [clientId]);

  // Silently refresh the active plan when returning via bfcache or foregrounding the app.
  useRevalidateOnReturn(() => {
    if (!clientId) return;
    const reqClientId = clientId;
    void fetchOverview(reqClientId).then((next) => {
      if (activeClientRef.current === reqClientId && next.kind === "ready") {
        setResult({ clientId: reqClientId, load: next });
      }
    });
  }, load.kind === "ready");

  const retry = () => setResult(null);
  if (load.kind !== "ready" || !load.assignment) return [load as Load<ClientOverview>, retry];
  if (load.assignment.calendar) {
    return [
      {
        kind: "ready",
        assignment: withCalendar(load.assignment, unsynced ?? [], toLocalDateString()),
      },
      retry,
    ];
  }
  // Count this week's workouts finished here before the server has them.
  const { week } = load.assignment;
  const extra = (unsynced ?? []).filter(
    (f) => f.localDate >= week.weekStart && f.localDate <= week.weekEnd,
  ).length;
  return [
    {
      kind: "ready",
      assignment: {
        ...load.assignment,
        nextUpScheduledId: null,
        week: { ...week, completed: week.completed + extra },
      },
    },
    retry,
  ];
}

/** Opens live mode for a plan day; from a calendar date, the workout it marks done (§8.3). */
export const startHref = (dayId: string, scheduledId?: string | null) =>
  scheduledId ? `/workout/${dayId}?scheduled=${scheduledId}` : `/workout/${dayId}`;

/** The unfinished workout on this device, if any, so Today and Plan offer to resume it. */
export function useOpenWorkout() {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  return useLiveQuery(
    async () => (clientId ? ((await activeSession(clientId)) ?? null) : null),
    [clientId],
  );
}

/** Loading, failed and empty states shared by Today and Plan. Returns null when there is a plan. */
export function OverviewStates({
  load,
  retry,
  namespace,
}: {
  load: Load<ClientOverview>;
  retry: () => void;
  namespace: "Today" | "PlanPage";
}) {
  const t = useTranslations("Today");
  const tPage = useTranslations(namespace);
  // A solo user's plan comes from themselves, not a coach (PRD §19).
  const solo = useIsSolo();
  if (load.kind === "loading") return <LoadingState rows={2} />;
  if (load.kind === "failed") {
    return (
      <ErrorState title={t("loadFailedTitle")} description={t("loadFailedBody")} onRetry={retry} />
    );
  }
  if (!load.assignment) {
    return (
      <EmptyState
        icon={namespace === "Today" ? Dumbbell : ListChecks}
        title={tPage("emptyTitle")}
        description={tPage(solo ? "emptyBodySolo" : "emptyBody")}
        action={<SoloSetupLink to="plan" />}
      />
    );
  }
  if (load.assignment.days.length === 0) {
    return (
      <EmptyState
        icon={ListChecks}
        title={t("noDaysTitle")}
        description={t(solo ? "noDaysBodySolo" : "noDaysBody")}
        action={<SoloSetupLink to="plans" />}
      />
    );
  }
  return null;
}
