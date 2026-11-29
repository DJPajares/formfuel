"use client";

import { toLocalDateString } from "@formfuel/shared";
import { Clock, Dumbbell, ListChecks, Play } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { MuscleTags } from "@/components/muscle-tags";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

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
  week: { completed: number; target: number | null };
}

type Load =
  { kind: "loading" } | { kind: "failed" } | { kind: "ready"; assignment: Overview | null };

/** The signed-in client's active plan with Next up and this week's progress (PRD §8). */
function useOverview(): [Load, () => void] {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    if (!clientId || load.kind !== "loading") return;
    let active = true;
    void (async (): Promise<Load> => {
      try {
        const res = await api.clients[":clientId"].assignment.$get({
          param: { clientId },
          query: { date: toLocalDateString() },
        });
        if (!res.ok) return { kind: "failed" };
        const { assignment } = await res.json();
        return { kind: "ready", assignment };
      } catch {
        return { kind: "failed" };
      }
    })().then((next) => {
      if (active) setLoad(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, load.kind]);

  return [load, () => setLoad({ kind: "loading" })];
}

const startHref = (dayId: string) => `/workout/${dayId}` as const;

/** Day title, muscle tags, estimated duration and description: the same header everywhere. */
function DayHeader({
  day,
  eyebrow,
  titleId,
  size,
}: {
  day: DaySummary;
  eyebrow: string;
  titleId: string;
  size: "lg" | "md";
}) {
  const t = useTranslations("PlanDay");
  return (
    <div className="flex flex-col gap-2">
      <p className="text-muted-foreground text-sm font-medium">{eyebrow}</p>
      <h2
        id={titleId}
        className={cn(
          "font-semibold tracking-tight",
          size === "lg" ? "text-2xl md:text-3xl" : "text-lg",
        )}
      >
        {day.title}
      </h2>
      <MuscleTags tags={day.muscleTags} />
      <p className="text-muted-foreground flex items-center gap-1.5 text-base tabular-nums md:text-sm">
        <Clock className="size-4" aria-hidden="true" />
        {t("minutes", { minutes: day.estimatedMinutes })}
      </p>
      {day.description && (
        <p className="text-muted-foreground max-w-prose text-base md:text-sm">{day.description}</p>
      )}
    </div>
  );
}

/** "2 of 4 sessions this week", with a segment per session when the plan sets a target. */
function WeekProgress({ week }: { week: Overview["week"] }) {
  const t = useTranslations("PlanDay");
  const { completed, target } = week;
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-medium tabular-nums md:text-sm">
        {target === null ? t("weekNoTarget", { completed }) : t("week", { completed, target })}
      </p>
      {target !== null && (
        // The sentence above carries the count; the segments only repeat it visually.
        <div className="flex gap-1" aria-hidden="true">
          {Array.from({ length: target }, (_, i) => (
            <span
              key={i}
              className={cn(
                "h-2 flex-1 rounded-full",
                i < completed ? "bg-primary" : "bg-muted-foreground/25",
              )}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Loading, failed and empty states shared by Today and Plan. Returns null when there is a plan. */
function OverviewStates({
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
        description={tPage("emptyBody")}
      />
    );
  }
  if (load.assignment.days.length === 0) {
    return <EmptyState icon={ListChecks} title={t("noDaysTitle")} description={t("noDaysBody")} />;
  }
  return null;
}

/** Client Today: the Next up day and this week's progress, with Start in the thumb zone. */
export function TodayNextUp() {
  const t = useTranslations("Today");
  const [load, retry] = useOverview();
  const states = <OverviewStates load={load} retry={retry} namespace="Today" />;
  if (load.kind !== "ready" || !load.assignment?.nextUp) return states;

  const { nextUp, dayCount, week, planTitle } = load.assignment;
  return (
    <>
      <section
        aria-labelledby="next-up-title"
        className="bg-surface flex flex-col gap-5 rounded-xl border p-4 md:max-w-2xl md:p-6"
      >
        <DayHeader
          day={nextUp}
          titleId="next-up-title"
          size="lg"
          eyebrow={t("nextUpDay", { position: nextUp.position + 1, count: dayCount })}
        />
        <WeekProgress week={week} />
        {/* On phone, Start sits fixed just above the bottom navigation, in thumb reach. */}
        <div className="bg-background/95 fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 border-t px-4 py-3 backdrop-blur md:static md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <Link
            href={startHref(nextUp.dayId)}
            className={buttonVariants({
              size: "lg",
              className: "h-12 w-full gap-2 text-base md:w-auto md:px-6 lg:h-11",
            })}
          >
            <Play className="size-5" aria-hidden="true" />
            {t("start")}
          </Link>
        </div>
      </section>
      <div className="flex flex-col items-start gap-1">
        <p className="text-muted-foreground text-base md:text-sm">
          {t("planName", { title: planTitle })}
        </p>
        <Link
          href="/plan"
          className="text-primary focus-visible:ring-ring rounded-sm py-2 underline underline-offset-4 outline-none focus-visible:ring-3"
        >
          {t("pickAnother")}
        </Link>
      </div>
      {/* Keeps the last content clear of the fixed Start bar on phone. */}
      <div className="h-16 md:hidden" aria-hidden="true" />
    </>
  );
}

/** Client Plan: every day as a card with the same header; any day can be started. */
export function PlanDays() {
  const t = useTranslations("PlanPage");
  const [load, retry] = useOverview();
  const states = <OverviewStates load={load} retry={retry} namespace="PlanPage" />;
  if (load.kind !== "ready" || !load.assignment || load.assignment.days.length === 0) {
    return states;
  }

  const { days, dayCount, nextUp, week, planTitle } = load.assignment;
  return (
    <>
      <div className="flex flex-col gap-3 md:max-w-md">
        <p className="text-lg font-semibold">{planTitle}</p>
        <WeekProgress week={week} />
        <p className="text-muted-foreground text-base md:text-sm">{t("anyDay")}</p>
      </div>
      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {days.map((day) => {
          const isNext = day.dayId === nextUp?.dayId;
          const titleId = `day-${day.dayId}`;
          const at = { position: day.position + 1, count: dayCount };
          return (
            <li
              key={day.dayId}
              aria-labelledby={titleId}
              className={cn(
                "bg-surface flex flex-col justify-between gap-4 rounded-xl border p-4",
                isNext && "border-primary",
              )}
            >
              <DayHeader
                day={day}
                titleId={titleId}
                size="md"
                eyebrow={isNext ? t("nextUpDay", at) : t("dayOf", at)}
              />
              <Link
                href={startHref(day.dayId)}
                aria-label={t("startDay", { title: day.title })}
                className={buttonVariants({
                  variant: isNext ? "default" : "outline",
                  className: "h-11 w-full gap-2 md:w-auto md:self-start md:px-4",
                })}
              >
                <Play className="size-4" aria-hidden="true" />
                {t("start")}
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
