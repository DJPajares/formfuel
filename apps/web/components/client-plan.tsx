"use client";

import {
  type DeviceOverview,
  type FinishedHere,
  overviewOnDevice,
  type PlanOverview,
  scheduledOn,
  toLocalDateString,
  type ScheduledEntry,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Dumbbell, ListChecks } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { isSolo, useMe } from "@/components/me-provider";
import { SoloSetupLink, useIsSolo } from "@/components/solo-setup-link";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { db } from "@/lib/offline/db";
import { activeSession } from "@/lib/offline/workout";
import { OVERVIEW_CACHE_PREFIX } from "@/lib/sign-out";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { saveWorkoutDays } from "@/lib/workout-day";

/** The overview as Today and Plan show it, with the calendar workout Next up starts from. */
export type ClientOverview = DeviceOverview;

type Load<T = PlanOverview> =
  { kind: "loading" } | { kind: "failed" } | { kind: "ready"; assignment: T | null };

// The last overview is kept on this device so Today and Plan open offline (PRD §20.1). It is keyed
// by user and removed on sign-out (lib/sign-out.ts).
function readCachedOverview(clientId: string): PlanOverview | null | undefined {
  try {
    const raw = localStorage.getItem(`${OVERVIEW_CACHE_PREFIX}${clientId}`);
    if (raw === null) return undefined;
    const cached = JSON.parse(raw) as PlanOverview | null;
    // A copy without a calendar is from when plans could be in rotation: it can't be shown.
    return cached && !cached.calendar ? undefined : cached;
  } catch {
    return undefined;
  }
}

/** Whether the schedule cached on this device has a workout on `localDate` (offline nutrition). */
export function cachedScheduledOn(clientId: string, localDate: string): boolean {
  return scheduledOn(readCachedOverview(clientId)?.calendar, localDate);
}

function cacheOverview(clientId: string, overview: PlanOverview | null): void {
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
      // The workouts saved on the device, so they open offline: the sessions of this week
      // and next (each date is its own session).
      if (assignment) {
        const dayIds = [assignment.calendar.next, ...assignment.calendar.entries].flatMap(
          (entry) => (entry?.dayId ? [entry.dayId] : []),
        );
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

const calendarListeners = new Set<(overview: Load) => void>();

/**
 * After the client changed their own calendar: saves this week and next for offline use, also from
 * a page that doesn't show them, and tells every page on screen.
 */
export async function calendarChanged(clientId: string): Promise<void> {
  const next = await fetchOverview(clientId);
  for (const listener of calendarListeners) listener(next);
}

/** Runs when the client changed their own calendar, while this page is on screen. */
export function useCalendarChanged(onChanged: (overview: Load) => void): void {
  const latest = useRef(onChanged);
  useEffect(() => {
    latest.current = onChanged;
  });
  useEffect(() => {
    const listener = (overview: Load) => latest.current(overview);
    calendarListeners.add(listener);
    return () => void calendarListeners.delete(listener);
  }, []);
}

/** This week's and next week's workouts, from the copy on this device. */
export const cachedEntries = (clientId: string): readonly ScheduledEntry[] =>
  readCachedOverview(clientId)?.calendar.entries ?? [];

/** The same, as they are now when the server answers. */
export const freshEntries = async (clientId: string): Promise<readonly ScheduledEntry[]> => {
  await fetchOverview(clientId);
  return cachedEntries(clientId);
};

/** Workouts finished on this device that the server hasn't counted yet (offline or syncing). */
async function unsyncedFinished(clientId: string): Promise<FinishedHere[]> {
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
  useCalendarChanged((next) => {
    if (clientId && next.kind === "ready") setResult({ clientId, load: next });
  });

  const retry = () => setResult(null);
  if (load.kind !== "ready" || !load.assignment) {
    return [load as Load<ClientOverview>, retry];
  }
  const assignment = overviewOnDevice(load.assignment, unsynced ?? [], toLocalDateString());
  return [{ kind: "ready", assignment }, retry];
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
  const { state } = useMe();
  // A solo user's plan comes from themselves, not a coach (PRD §19).
  const solo = useIsSolo();
  const noCoach = state.kind === "ready" && !state.me.hasActiveCoach && !isSolo(state.me);
  if (load.kind === "loading") return <LoadingState rows={2} />;
  if (load.kind === "failed") {
    return (
      <ErrorState title={t("loadFailedTitle")} description={t("loadFailedBody")} onRetry={retry} />
    );
  }
  if (!load.assignment) {
    if (noCoach) {
      return (
        <EmptyState
          icon={namespace === "Today" ? Dumbbell : ListChecks}
          title={tPage("noCoachTitle")}
          description={tPage("noCoachBody")}
          action={
            <Link
              href="/invite"
              className={buttonVariants({
                className: "h-12 w-full rounded-full md:w-auto md:px-6",
              })}
            >
              {t("enterCoachCode")}
            </Link>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={namespace === "Today" ? Dumbbell : ListChecks}
        title={tPage("emptyTitle")}
        description={tPage(solo ? "emptyBodySolo" : "emptyBody")}
        action={<SoloSetupLink to="plan" />}
      />
    );
  }
  // An empty calendar isn't an unfinished plan: Today shows it as a rest day (PRD §8.3).
  if (namespace === "Today") return null;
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
