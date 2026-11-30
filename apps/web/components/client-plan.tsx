"use client";

import { toLocalDateString } from "@formfuel/shared";
import { Clock, Dumbbell, ListChecks, Play } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram, MuscleTags } from "@/components/muscle-indicator";
import { SoloSetupLink, useIsSolo } from "@/components/solo-setup-link";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { OVERVIEW_CACHE_PREFIX } from "@/lib/sign-out";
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

/** The signed-in client's active plan with Next up and this week's progress (PRD §8). */
function useOverview(): [Load, () => void] {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  // Tagged with the client it belongs to, so a different account never sees another's plan.
  const [result, setResult] = useState<{ clientId: string; load: Load } | null>(null);
  const load: Load = result && result.clientId === clientId ? result.load : { kind: "loading" };

  useEffect(() => {
    if (!clientId || load.kind !== "loading") return;
    let active = true;
    void (async (): Promise<Load> => {
      try {
        const res = await api.clients[":clientId"].assignment.$get({
          param: { clientId },
          query: { date: toLocalDateString() },
        });
        if (res.ok) {
          const { assignment } = await res.json();
          cacheOverview(clientId, assignment);
          return { kind: "ready", assignment };
        }
      } catch {
        // Offline or unreachable: fall back to the copy on this device.
      }
      const cached = readCachedOverview(clientId);
      return cached === undefined ? { kind: "failed" } : { kind: "ready", assignment: cached };
    })().then((next) => {
      if (active) setResult({ clientId, load: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, load.kind]);

  return [load, () => setResult(null)];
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
  const Heading = size === "lg" ? "h2" : "h3";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-muted-foreground text-base font-medium md:text-sm">{eyebrow}</p>
          <Heading
            id={titleId}
            className={cn(
              "font-semibold tracking-tight",
              size === "lg" ? "text-2xl md:text-3xl" : "text-lg",
            )}
          >
            {day.title}
          </Heading>
        </div>
        <MuscleDiagram tags={day.muscleTags} className={size === "lg" ? "w-28 md:w-36" : "w-24"} />
      </div>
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
                i >= completed
                  ? "bg-muted-foreground/25"
                  : completed >= target
                    ? "bg-success"
                    : "bg-primary",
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

/** Client Today: the Next up day and this week's progress, with Start in the thumb zone. */
export function TodayNextUp() {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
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
          eyebrow={tDay("nextUpDay", { position: nextUp.position + 1, count: dayCount })}
        />
        <WeekProgress week={week} />
        {/* Phone and tablet: Start is fixed at the bottom in thumb reach, above the bottom bar on
            phone and beside the rail on tablet. Desktop: it sits in the card. */}
        <div className="bg-background/95 fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 border-t px-4 py-3 backdrop-blur md:bottom-0 md:left-24 md:px-6 md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          <Link
            href={startHref(nextUp.dayId)}
            className={buttonVariants({
              size: "lg",
              className: "h-12 w-full gap-2 text-base lg:h-11 lg:w-auto lg:px-6",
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
          className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
        >
          {t("pickAnother")}
        </Link>
      </div>
      {/* Keeps the last content clear of the fixed Start bar on phone and tablet. */}
      <div className="h-16 lg:hidden" aria-hidden="true" />
    </>
  );
}

/** Client Plan: every day as a card with the same header; any day can be started. */
export function PlanDays() {
  const t = useTranslations("PlanPage");
  const tDay = useTranslations("PlanDay");
  const [load, retry] = useOverview();
  const states = <OverviewStates load={load} retry={retry} namespace="PlanPage" />;
  if (load.kind !== "ready" || !load.assignment || load.assignment.days.length === 0) {
    return states;
  }

  const { days, dayCount, nextUp, week, planTitle } = load.assignment;
  return (
    <>
      <div className="flex flex-col gap-3 md:max-w-md">
        <h2 className="text-lg font-semibold">{planTitle}</h2>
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
                eyebrow={isNext ? tDay("nextUpDay", at) : t("dayOf", at)}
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
