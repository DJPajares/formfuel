"use client";

import { toLocalDateString } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SubPageHeader } from "@/components/client-workspace";
import { useMoveWorkout } from "@/components/move-workout";
import { useMe } from "@/components/me-provider";
import { type Load, ScheduleCalendar, useCalendarNav } from "@/components/schedule-calendar";
import { useScheduledPreview } from "@/components/scheduled-preview";
import { WorkoutPreviewSheet } from "@/components/workout-preview-sheet";
import { api } from "@/lib/api";
import type { ScheduledEntry } from "@/lib/schedule";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";

interface Schedule {
  /** How the plan is scheduled: only a calendar has dates. Null without a plan. */
  mode: "calendar" | "rotation" | null;
  entries: ScheduledEntry[];
}

async function fetchSchedule(clientId: string, from: string, to: string): Promise<Load<Schedule>> {
  try {
    const res = await api.clients[":clientId"].schedule.$get({
      param: { clientId },
      query: { from, to },
    });
    if (!res.ok) return { kind: "failed" };
    const { scheduleMode, entries } = await res.json();
    const mode = scheduleMode === "calendar" || scheduleMode === "rotation" ? scheduleMode : null;
    return { kind: "ready", value: { mode, entries: mode === "calendar" ? entries : [] } };
  } catch {
    return { kind: "failed" };
  }
}

/**
 * The client's own training calendar (PRD §8.3): the month or a week of the workouts their
 * coach scheduled, with what is done, missed or still to come. Tapping a workout shows its
 * exercises, starts it when it isn't done yet, and moves one that is near to another day.
 */
export function ClientCalendar() {
  const t = useTranslations("Schedule");
  const previewOf = useScheduledPreview();
  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;
  const [today] = useState(() => toLocalDateString());
  const nav = useCalendarNav(today);
  const { windowStart, windowEnd } = nav;
  const key = clientId ? `${clientId}:${windowStart}:${windowEnd}` : null;
  const [result, setResult] = useState<{ key: string; load: Load<Schedule> } | null>(null);
  const load: Load<Schedule> = key && result?.key === key ? result.load : { kind: "loading" };
  const [open, setOpen] = useState<ScheduledEntry | null>(null);

  useEffect(() => {
    if (!clientId || !key || load.kind !== "loading") return;
    let active = true;
    void fetchSchedule(clientId, windowStart, windowEnd).then((next) => {
      if (active) setResult({ key, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, key, windowStart, windowEnd, load.kind]);

  const refresh = () => {
    if (!clientId || !key) return;
    void fetchSchedule(clientId, windowStart, windowEnd).then((next) => {
      if (next.kind === "ready") setResult({ key, load: next });
    });
  };
  // Back from a workout: its status may have changed.
  useRevalidateOnReturn(refresh, load.kind === "ready");
  const mover = useMoveWorkout({
    clientId,
    today,
    entries: load.kind === "ready" ? load.value.entries : [],
    onMoved: refresh,
  });
  const openDays = open && mover.openFor(open);

  const entries: Load<ScheduledEntry[]> =
    load.kind === "ready" ? { kind: "ready", value: load.value.entries } : load;
  // Without a calendar there are no dates, so no calendar: every day would read as rest.
  const noDates = load.kind === "ready" && load.value.mode !== "calendar" ? load.value.mode : false;

  return (
    <div className="flex w-full flex-col gap-4">
      <SubPageHeader title={t("clientTitle")} backHref="/plan" backLabel={t("backToPlan")} />

      {noDates !== false ? (
        <p className="bg-surface-raised text-muted-foreground rounded-xl p-3 text-sm leading-relaxed">
          {t(noDates === "rotation" ? "clientRotation" : "clientNoPlan")}
        </p>
      ) : (
        <ScheduleCalendar
          nav={nav}
          entries={entries}
          hint={t("openHint")}
          emptyText={t("clientDayRest")}
          onRetry={() => setResult(null)}
          onOpen={setOpen}
          headingLevel={2}
        />
      )}

      <WorkoutPreviewSheet
        clientId={clientId}
        target={
          open &&
          previewOf(
            open,
            today,
            openDays &&
              (() => {
                setOpen(null);
                openDays();
              }),
          )
        }
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(null);
        }}
      />
      {mover.sheet}
    </div>
  );
}
