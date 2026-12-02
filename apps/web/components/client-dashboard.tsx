"use client";

import { addDays, type ScheduleMode, toLocalDateString, weekOf } from "@formfuel/shared";
import {
  ArrowRight,
  CalendarX2,
  Check,
  ChevronRight,
  Heart,
  ListChecks,
  Salad,
  Settings2,
  Trophy,
  X,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BackLink,
  CLIENTS_PATH,
  type ClientIdentity,
  clientPageHref,
} from "@/components/client-workspace";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { LoadingState } from "@/components/states";
import { type Digest, fetchDigest, utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { formatEnergy } from "@/lib/format";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

/** What a card shows while its data loads, after a failure, and once it's there. */
type Loaded<T> = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; value: T };

/** Loads one card's data once per client; each card loads on its own, so one failure stays local. */
function useLoaded<T>(clientId: string, load: () => Promise<T | null>): Loaded<T> {
  const [result, setResult] = useState<{ clientId: string; value: Loaded<T> } | null>(null);
  // The loader closes over this render's client; keep the latest without re-running the effect.
  const loadRef = useRef(load);
  const activeClientRef = useRef(clientId);
  useLayoutEffect(() => {
    loadRef.current = load;
    activeClientRef.current = clientId;
  });
  useEffect(() => {
    let active = true;
    void loadRef
      .current()
      .catch(() => null)
      .then((value) => {
        if (active) {
          setResult({
            clientId,
            value: value === null ? { kind: "failed" } : { kind: "ready", value },
          });
        }
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  const current = result?.clientId === clientId ? result.value : { kind: "loading" as const };
  useRevalidateOnReturn(() => {
    void loadRef
      .current()
      .catch(() => null)
      .then((value) => {
        if (activeClientRef.current === clientId && value !== null) {
          setResult({ clientId, value: { kind: "ready", value } });
        }
      });
  }, current.kind === "ready");

  return current;
}

interface Overview {
  planTitle: string;
  scheduleMode: ScheduleMode;
  dayCount: number;
  nextUp: { title: string; estimatedMinutes: number } | null;
  calendar: {
    entries: { id: string; localDate: string; title: string; doneDate: string | null }[];
    next: { localDate: string; title: string } | null;
  } | null;
}

interface Targets {
  dayType: "training" | "rest";
  training: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  rest: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
}

interface LastWorkout {
  title: string | null;
  localDate: string;
  prCount: number;
}

async function loadOverview(clientId: string, today: string) {
  const res = await api.clients[":clientId"].assignment.$get({
    param: { clientId },
    query: { date: today },
  });
  if (!res.ok) return null;
  const { assignment } = await res.json();
  return { assignment: assignment as Overview | null };
}

async function loadFlags(clientId: string) {
  const res = await api.clients[":clientId"]["pain-flags"].$get({ param: { clientId } });
  return res.ok ? (await res.json()).flags.length : null;
}

async function loadTargets(clientId: string, today: string) {
  const res = await api.clients[":clientId"].nutrition.targets.$get({
    param: { clientId },
    query: { date: today },
  });
  return res.ok ? ((await res.json()) as Targets) : null;
}

async function loadLastWorkout(clientId: string) {
  const res = await api.clients[":clientId"].sessions.$get({ param: { clientId }, query: {} });
  if (!res.ok) return null;
  const [last] = (await res.json()).sessions;
  return {
    last: last
      ? ({ title: last.title, localDate: last.localDate, prCount: last.prs.length } as LastWorkout)
      : null,
  };
}

const cardClass =
  "bg-surface digest-tile focus-visible:ring-ring flex flex-col gap-3 rounded-2xl border p-5 outline-none focus-visible:ring-2";

/** A card's heading; its id names the card's link, so the link isn't read as the whole card. */
function CardHead({ id, icon, children }: { id: string; icon: ReactNode; children: ReactNode }) {
  return (
    <span className="text-muted-foreground flex items-center justify-between gap-2 text-sm font-semibold tracking-wider uppercase">
      <h2 id={id} className="inline-flex items-center gap-2">
        {icon}
        {children}
      </h2>
      <ArrowRight className="size-4" aria-hidden="true" />
    </span>
  );
}

function CardFailed() {
  const t = useTranslations("ClientHub");
  return <p className="text-muted-foreground text-base md:text-sm">{t("cardFailed")}</p>;
}

/**
 * Coach: one client's dashboard (PRD §13). A calm overview with one headline per area, each card
 * opening that area's page; what needs the coach shows first, and only when there is something.
 */
export function ClientDashboard({ who }: { who: ClientIdentity }) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const { clientId, self } = who;
  const [today] = useState(() => toLocalDateString());
  const week = weekOf(today);

  const overview = useLoaded(clientId, () => loadOverview(clientId, today));
  const digest = useLoaded(clientId, () => fetchDigest(clientId, week.start));
  const flags = useLoaded(clientId, () => (self ? Promise.resolve(0) : loadFlags(clientId)));
  const targets = useLoaded(clientId, () => loadTargets(clientId, today));
  const history = useLoaded(clientId, () => loadLastWorkout(clientId));

  const assignment = overview.kind === "ready" ? overview.value.assignment : null;
  // With the date: the next workout can be weeks away.
  const shortDay = (date: string) =>
    format.dateTime(utcDate(date), {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  const modeLabel =
    assignment && t(assignment.scheduleMode === "calendar" ? "modeCalendar" : "modeRotation");
  const subtitle = self ? t("selfSubtitle") : who.since;

  return (
    <div className="flex w-full flex-col gap-5">
      <BackLink href={CLIENTS_PATH} label={tClients("back")} />

      <header className="flex items-center gap-4">
        <PlanAvatar id={clientId} name={who.name} isSelf={self} className="size-14 text-lg" />
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight md:text-3xl">
            {who.name}
          </h1>
          <p className="text-muted-foreground text-base md:text-sm">
            {modeLabel ? t("subtitleWithMode", { subtitle, mode: modeLabel }) : subtitle}
          </p>
        </div>
      </header>

      <NeedsYou clientId={clientId} self={self} flags={flags} digest={digest} />

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
        <WeekCard
          clientId={clientId}
          digest={digest}
          overview={overview}
          today={today}
          weekStart={week.start}
        />

        {/* Plan & schedule */}
        <Link
          href={clientPageHref(clientId, "plan")}
          aria-labelledby="hub-plan"
          className={cardClass}
        >
          <CardHead id="hub-plan" icon={<ListChecks className="size-4" aria-hidden="true" />}>
            {t("planHeading")}
          </CardHead>
          {overview.kind === "loading" ? (
            <LoadingState rows={1} />
          ) : overview.kind === "failed" ? (
            <CardFailed />
          ) : !assignment ? (
            <p className="text-base font-semibold">{t(self ? "noPlanSelf" : "noPlan")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-lg font-bold">{assignment.planTitle}</p>
                <span className="bg-primary/15 text-primary rounded-full px-2.5 py-0.5 text-sm font-semibold">
                  {t(assignment.scheduleMode === "calendar" ? "modeCalendar" : "modeRotation")}
                </span>
              </div>
              <p className="bg-surface-raised rounded-xl px-3.5 py-2.5 text-base md:text-sm">
                {planLine(t, assignment, today, shortDay)}
              </p>
            </>
          )}
        </Link>

        {/* Nutrition targets */}
        <Link
          href={clientPageHref(clientId, "nutrition")}
          aria-labelledby="hub-nutrition"
          className={cardClass}
        >
          <CardHead id="hub-nutrition" icon={<Salad className="size-4" aria-hidden="true" />}>
            {t("nutritionHeading")}
          </CardHead>
          {targets.kind === "loading" ? (
            <LoadingState rows={1} />
          ) : targets.kind === "failed" ? (
            <CardFailed />
          ) : (
            (() => {
              const { dayType } = targets.value;
              const active = dayType === "training" ? targets.value.training : targets.value.rest;
              if (!targets.value.training && !targets.value.rest) {
                return (
                  <p className="text-base font-semibold">
                    {t(self ? "noTargetsSelf" : "noTargets")}
                  </p>
                );
              }
              return (
                <>
                  <p className="text-2xl font-extrabold tabular-nums">
                    {active ? formatEnergy(tUnits, active.kcal) : t("noTargetToday")}
                    <span className="text-muted-foreground ml-2 text-sm font-semibold">
                      {t(dayType === "training" ? "trainingDay" : "restDay")}
                    </span>
                  </p>
                  {active && (
                    <p className="text-muted-foreground text-base tabular-nums md:text-sm">
                      {t("macros", {
                        protein: active.proteinG,
                        carbs: active.carbsG,
                        fat: active.fatG,
                      })}
                    </p>
                  )}
                  {digest.kind === "ready" && digest.value && (
                    <p className="text-muted-foreground text-base md:text-sm">
                      {t("foodDays", { days: digest.value.foodLogDays })}
                    </p>
                  )}
                </>
              );
            })()
          )}
        </Link>

        {/* Workout history */}
        <Link
          href={clientPageHref(clientId, "history")}
          aria-labelledby="hub-history"
          className={cn(cardClass, "md:col-span-2 lg:col-span-1")}
        >
          <CardHead id="hub-history" icon={<Trophy className="size-4" aria-hidden="true" />}>
            {t("historyHeading")}
          </CardHead>
          {history.kind === "loading" ? (
            <LoadingState rows={1} />
          ) : history.kind === "failed" ? (
            <CardFailed />
          ) : !history.value.last ? (
            <p className="text-base font-semibold">{t("noWorkouts")}</p>
          ) : (
            <>
              <p className="text-lg font-bold">
                {t("lastWorkout", {
                  title: history.value.last.title ?? t("untitled"),
                  day: format.dateTime(utcDate(history.value.last.localDate), {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  }),
                })}
              </p>
              {history.value.last.prCount > 0 && (
                <p className="text-pr inline-flex items-center gap-1.5 text-base font-semibold md:text-sm">
                  <Trophy className="size-4" aria-hidden="true" />
                  {t("prs", { count: history.value.last.prCount })}
                </p>
              )}
            </>
          )}
        </Link>
      </div>

      {!self && (
        <Link
          href={clientPageHref(clientId, "coaching")}
          className="bg-surface focus-visible:ring-ring flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-5 py-3 outline-none focus-visible:ring-2"
        >
          <span className="flex items-center gap-3">
            <Settings2 className="text-muted-foreground size-5" aria-hidden="true" />
            <span>
              <span className="block font-semibold">{t("coachingHeading")}</span>
              <span className="text-muted-foreground block text-sm">{who.since}</span>
            </span>
          </span>
          <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

type Translate = ReturnType<typeof useTranslations<"ClientHub">>;

/** The plan card's one line: today's workout, what's next, or a rest day. */
function planLine(
  t: Translate,
  assignment: Overview,
  today: string,
  day: (date: string) => string,
): string {
  if (assignment.dayCount === 0) return t("noDays");
  if (assignment.nextUp) {
    return t(assignment.scheduleMode === "calendar" ? "todayLine" : "nextUpLine", {
      title: assignment.nextUp.title,
      minutes: assignment.nextUp.estimatedMinutes,
    });
  }
  if (!assignment.calendar) return t("noDays");
  const upcoming =
    assignment.calendar.entries.find((e) => e.localDate > today && e.doneDate === null) ??
    assignment.calendar.next;
  // Done today, even when it was an earlier day's workout caught up on today.
  const doneToday = assignment.calendar.entries.some((e) => e.doneDate === today);
  const lead = t(doneToday ? "doneToday" : "restToday");
  return upcoming
    ? t("thenNext", { lead, title: upcoming.title, day: day(upcoming.localDate) })
    : t("nothingNext", { lead });
}

/** What needs the coach: unacknowledged pain flags and missed workouts. A calm line otherwise. */
function NeedsYou({
  clientId,
  self,
  flags,
  digest,
}: {
  clientId: string;
  self: boolean;
  flags: Loaded<number>;
  digest: Loaded<Digest | null>;
}) {
  const t = useTranslations("ClientHub");
  if (flags.kind === "loading" || digest.kind === "loading") return null;
  const flagCount = flags.kind === "ready" ? flags.value : 0;
  const missed = digest.kind === "ready" && digest.value ? digest.value.missed.length : 0;
  if (flagCount === 0 && missed === 0) {
    // Yourself (solo) needs no all-clear; nor does a page that couldn't check.
    if (self || flags.kind === "failed" || digest.kind === "failed") return null;
    return (
      <p className="border-success/30 bg-success/10 text-success flex items-center gap-2.5 rounded-xl border px-4 py-3 text-base md:text-sm">
        <Check className="size-4 shrink-0" aria-hidden="true" />
        {t("allClear")}
      </p>
    );
  }
  return (
    <section aria-label={t("needsYou")} className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
      {flagCount > 0 && (
        <Link
          href={clientPageHref(clientId, "history")}
          className="border-danger/35 bg-danger/10 focus-visible:ring-ring flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 outline-none focus-visible:ring-2"
        >
          <Heart className="text-danger size-5 shrink-0" aria-hidden="true" />
          <span className="flex-1 font-semibold">{t("painFlags", { count: flagCount })}</span>
          <span className="text-danger text-sm font-semibold">{t("review")}</span>
        </Link>
      )}
      {missed > 0 && (
        <Link
          href={clientPageHref(clientId, "plan")}
          className="border-warning/35 bg-warning/10 focus-visible:ring-ring flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-3 outline-none focus-visible:ring-2"
        >
          <CalendarX2 className="text-warning size-5 shrink-0" aria-hidden="true" />
          <span className="flex-1 font-semibold">{t("missed", { count: missed })}</span>
          <span className="text-warning text-sm font-semibold">{t("openSchedule")}</span>
        </Link>
      )}
    </section>
  );
}

type DayMark = "done" | "missed" | "today" | "planned" | "none";

/** This week at a glance: done against the target or schedule, each day's mark, and readiness. */
function WeekCard({
  clientId,
  digest,
  overview,
  today,
  weekStart,
}: {
  clientId: string;
  digest: Loaded<Digest | null>;
  overview: Loaded<{ assignment: Overview | null }>;
  today: string;
  weekStart: string;
}) {
  const t = useTranslations("ClientHub");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const value = digest.kind === "ready" ? digest.value : null;
  const calendar = overview.kind === "ready" ? (overview.value.assignment?.calendar ?? null) : null;

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    const done = value?.workouts.some((w) => w.completed && w.localDate === date) ?? false;
    const missed = value?.missed.some((m) => m.localDate === date) ?? false;
    const onDate = calendar?.entries.filter((e) => e.localDate === date) ?? [];
    // A calendar workout can be done on another date; its own date still counts as done.
    const doneElsewhere = onDate.some((e) => e.doneDate !== null);
    const scheduled = onDate.some((e) => e.doneDate === null);
    const mark: DayMark =
      done || doneElsewhere
        ? "done"
        : missed
          ? "missed"
          : scheduled && date === today
            ? "today"
            : scheduled && date > today
              ? "planned"
              : "none";
    return {
      date,
      mark,
      narrow: format.dateTime(utcDate(date), { weekday: "narrow", timeZone: "UTC" }),
      long: format.dateTime(utcDate(date), { weekday: "long", timeZone: "UTC" }),
    };
  });

  const pct =
    value && value.target ? Math.min(1, value.completed / value.target) : value?.completed ? 1 : 0;
  const R = 34;
  const C = 2 * Math.PI * R;

  return (
    <Link
      href={clientPageHref(clientId, "digest")}
      aria-labelledby="hub-week"
      className={cn(cardClass, "md:col-span-2 lg:col-span-3")}
    >
      <CardHead id="hub-week" icon={null}>
        {t("weekHeading")}
      </CardHead>
      {digest.kind === "loading" ? (
        <LoadingState rows={1} />
      ) : !value ? (
        <CardFailed />
      ) : (
        <div className="flex flex-wrap items-center gap-5 md:gap-7">
          <div className="relative flex size-20 shrink-0 items-center justify-center">
            <svg className="size-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
              <circle
                cx="40"
                cy="40"
                r={R}
                fill="none"
                stroke="var(--surface-raised)"
                strokeWidth="8"
              />
              <circle
                cx="40"
                cy="40"
                r={R}
                fill="none"
                stroke="var(--primary)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={C.toFixed(1)}
                strokeDashoffset={(C * (1 - pct)).toFixed(1)}
                className="digest-ring-progress"
              />
            </svg>
            <span aria-hidden="true" className="absolute text-lg font-extrabold tabular-nums">
              {value.target !== null
                ? t("ring", { done: value.completed, target: value.target })
                : format.number(value.completed)}
            </span>
          </div>
          <div className="flex min-w-0 basis-full flex-col gap-3 sm:flex-1 sm:basis-0">
            <p className="text-lg font-bold">
              {value.target !== null
                ? t("weekDone", { completed: value.completed, target: value.target })
                : t("weekDoneNoTarget", { count: value.completed })}
            </p>
            <ol className="grid max-w-md grid-cols-7 gap-1.5">
              {days.map((d) => (
                <li key={d.date} className="flex flex-col items-center gap-1">
                  <span className="text-muted-foreground text-xs font-semibold" aria-hidden="true">
                    {d.narrow}
                  </span>
                  <span
                    className={cn(
                      "flex size-8 items-center justify-center rounded-full text-xs font-bold",
                      d.mark === "done" && "bg-primary text-primary-foreground",
                      d.mark === "missed" && "border-warning text-warning border-2",
                      d.mark === "today" && "border-primary text-primary border-2",
                      d.mark === "planned" && "border-input border-2 border-dashed",
                      d.mark === "none" && "bg-surface-raised",
                    )}
                  >
                    {d.mark === "done" && <Check className="size-4" aria-hidden="true" />}
                    {d.mark === "missed" && <X className="size-4" aria-hidden="true" />}
                    <span className="sr-only">
                      {d.mark === "none"
                        ? t("dayNone", { day: d.long })
                        : t("dayMark", {
                            day: d.long,
                            status:
                              d.mark === "planned"
                                ? tSchedule("status_upcoming")
                                : tSchedule(`status_${d.mark}`),
                          })}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
          {(value.readiness.energy !== null || value.readiness.soreness !== null) && (
            <dl className="flex gap-2.5 md:flex-col">
              {value.readiness.energy !== null && (
                <div className="bg-surface-raised rounded-xl px-3.5 py-2">
                  <dt className="text-muted-foreground text-xs">{t("energy")}</dt>
                  <dd className="text-base font-bold tabular-nums">
                    {format.number(value.readiness.energy, { maximumFractionDigits: 1 })}
                  </dd>
                </div>
              )}
              {value.readiness.soreness !== null && (
                <div className="bg-surface-raised rounded-xl px-3.5 py-2">
                  <dt className="text-muted-foreground text-xs">{t("soreness")}</dt>
                  <dd className="text-base font-bold tabular-nums">
                    {format.number(value.readiness.soreness, { maximumFractionDigits: 1 })}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </div>
      )}
    </Link>
  );
}
