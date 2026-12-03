"use client";

import { toLocalDateString } from "@formfuel/shared";
import { ArrowLeft, CalendarDays } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { startHref } from "@/components/client-plan";
import { useMe } from "@/components/me-provider";
import {
  type Load,
  ScheduleCalendar,
  useCalendarNav,
  useShortDate,
} from "@/components/schedule-calendar";
import { StatusLabel } from "@/components/schedule-status";
import { WorkoutPreviewSheet } from "@/components/workout-preview-sheet";
import { api } from "@/lib/api";
import { entryStatus, type ScheduledEntry } from "@/lib/schedule";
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
 * The client's own training calendar (PRD §8.3), read-only: the month or a week of the workouts
 * their coach scheduled, with what is done, missed or still to come. Tapping a workout shows its
 * exercises, and starts it when it isn't done yet.
 */
export function ClientCalendar() {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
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

  // Back from a workout: its status may have changed.
  useRevalidateOnReturn(() => {
    if (!clientId || !key) return;
    void fetchSchedule(clientId, windowStart, windowEnd).then((next) => {
      if (next.kind === "ready") setResult({ key, load: next });
    });
  }, load.kind === "ready");

  const entries: Load<ScheduledEntry[]> =
    load.kind === "ready" ? { kind: "ready", value: load.value.entries } : load;
  // Without a calendar there are no dates, so no calendar: every day would read as rest.
  const noDates = load.kind === "ready" && load.value.mode !== "calendar" ? load.value.mode : false;

  const status = open ? entryStatus(open, today) : null;
  const startable = open !== null && open.dayId !== null && status !== "done";

  return (
    <section aria-labelledby="client-calendar" className="flex w-full flex-col gap-4">
      <Link
        href="/plan"
        className="bg-surface-raised text-foreground focus-visible:ring-ring inline-flex h-11 shrink-0 items-center gap-1.5 self-start rounded-full px-3.5 text-sm font-semibold transition-opacity outline-none hover:opacity-85 focus-visible:ring-2 lg:h-10"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("backToPlan")}
      </Link>
      <div className="flex flex-col gap-1">
        <h1 id="client-calendar" className="flex items-center gap-2 text-2xl font-bold">
          <CalendarDays className="text-primary size-6" aria-hidden="true" />
          {t("clientTitle")}
        </h1>
        <p className="text-muted-foreground text-base md:text-sm">{t("clientIntro")}</p>
      </div>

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
          open && {
            dayId: open.dayId,
            title: open.title,
            meta: shortDate(open.localDate),
            status: status && <StatusLabel status={status} />,
            // A finished workout's day is gone once all its dates are done: it isn't "removed".
            removedText:
              status === "done" && open.doneDate
                ? t("doneHistory", { date: shortDate(open.doneDate) })
                : undefined,
            start: startable
              ? status === "missed"
                ? {
                    href: startHref(open.dayId!, open.id),
                    label: t("doLate"),
                    ariaLabel: t("doLateLabel", { title: open.title }),
                  }
                : {
                    href: startHref(open.dayId!, open.id),
                    label: t(status === "inProgress" ? "resumeLabelFor" : "startLabelFor", {
                      title: open.title,
                    }),
                  }
              : null,
          }
        }
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(null);
        }}
      />
    </section>
  );
}
