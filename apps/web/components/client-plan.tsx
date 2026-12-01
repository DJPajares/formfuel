"use client";

import { toLocalDateString } from "@formfuel/shared";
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
import { OVERVIEW_CACHE_PREFIX } from "@/lib/sign-out";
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
  dayCount: number;
  nextUp: DaySummary | null;
  days: DaySummary[];
  week: { weekStart: string; weekEnd: string; completed: number; target: number | null };
}

type Load =
  { kind: "loading" } | { kind: "failed" } | { kind: "ready"; assignment: Overview | null };

// The last overview is kept on this device so Today and Plan open offline (PRD §20.1). It is keyed
// by user and removed on sign-out (lib/sign-out.ts).
function readCachedOverview(clientId: string): Overview | null | undefined {
  try {
    const raw = localStorage.getItem(`${OVERVIEW_CACHE_PREFIX}${clientId}`);
    return raw === null ? undefined : (JSON.parse(raw) as Overview | null);
  } catch {
    return undefined;
  }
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
      // Every day of the plan is saved on the device, so any workout opens offline.
      if (assignment) {
        void saveWorkoutDays(
          clientId,
          assignment.days.map((day) => day.dayId),
        );
      }
      return { kind: "ready", assignment };
    }
  } catch {
    // Offline or unreachable: fall back to the copy on this device.
  }
  const cached = readCachedOverview(clientId);
  return cached === undefined ? { kind: "failed" } : { kind: "ready", assignment: cached };
}

/** Workouts finished on this device that the server hasn't counted yet (offline or syncing). */
async function unsyncedFinished(clientId: string): Promise<string[]> {
  const items = await db.outbox
    .where({ clientId })
    .filter((item) => item.kind === "workoutSession")
    .toArray();
  const rows = await db.workoutSessions.bulkGet(items.map((item) => item.id));
  return rows.flatMap((row) =>
    row && row.completedAt !== null && row.deletedAt === null ? [row.localDate] : [],
  );
}

/** The signed-in client's active plan with Next up and this week's progress (PRD §8). */
export function useOverview(): [Load, () => void] {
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

  const retry = () => setResult(null);
  if (load.kind !== "ready" || !load.assignment || !unsynced?.length) return [load, retry];
  // Count this week's workouts finished here before the server has them.
  const { week } = load.assignment;
  const extra = unsynced.filter((date) => date >= week.weekStart && date <= week.weekEnd).length;
  return [
    {
      kind: "ready",
      assignment: { ...load.assignment, week: { ...week, completed: week.completed + extra } },
    },
    retry,
  ];
}

export const startHref = (dayId: string) => `/workout/${dayId}` as const;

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
  load: Load;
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
        action={<SoloSetupLink />}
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
