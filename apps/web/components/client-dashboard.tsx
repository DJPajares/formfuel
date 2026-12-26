"use client";

import {
  type PlanOverview,
  planStatus,
  toLocalDateString,
  weekMarks,
  weekOf,
} from "@formfuel/shared";
import { ChevronRight, Settings2 } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fetchClientProgress } from "@/components/client-progress-data";
import {
  CLIENTS_PATH,
  type ClientIdentity,
  clientPageHref,
  SubPageHeader,
} from "@/components/client-workspace";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { useNoteReview } from "@/components/note-reply";
import { PainFlagsReview } from "@/components/pain-flags-review";
import { LoadingState } from "@/components/states";
import { CardHeading, MeterBar, Ring, RingNumber, WeekColumns } from "@/components/summary";
import { buttonVariants } from "@/components/ui/button";
import { type StripDay, WeekStrip } from "@/components/week-strip";
import { type Digest, fetchDigest, utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { useDayWord } from "@/lib/day-word";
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

type Overview = PlanOverview;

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
  "summary-card focus-visible:ring-ring flex min-w-0 flex-col outline-none focus-visible:ring-3";

function CardFailed() {
  const t = useTranslations("ClientHub");
  return <p className="text-muted-foreground text-base">{t("cardFailed")}</p>;
}

/**
 * Coach: one client at a glance (PRD §13). A pain flag to review comes first, then their week, their
 * next workout, food and training, each card opening that area's page.
 */
export function ClientDashboard({
  who,
  onReviewed,
}: {
  who: ClientIdentity;
  onReviewed?: () => void;
}) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  const { clientId, self } = who;
  const [today] = useState(() => toLocalDateString());
  const week = weekOf(today);

  const overview = useLoaded(clientId, () => loadOverview(clientId, today));
  const digest = useLoaded(clientId, () => fetchDigest(clientId, week.start));
  const review = useNoteReview(clientId);

  return (
    <div className="flex w-full min-w-0 flex-col gap-3">
      <SubPageHeader
        title={who.name}
        backHref={CLIENTS_PATH}
        backLabel={tClients("back")}
        // From xl the list is right beside it.
        backClassName="xl:hidden"
        actions={
          !self && (
            <Link
              href={clientPageHref(clientId, "coaching")}
              aria-label={t("coachingHeading")}
              className={buttonVariants({
                variant: "secondary",
                size: "icon",
                className: "size-11 rounded-full",
              })}
            >
              <Settings2 className="size-5" aria-hidden="true" />
            </Link>
          )
        }
      />

      {!self && (
        <PainFlagsReview
          clientId={clientId}
          review={{
            ...review,
            onAcknowledged: (noteId) => {
              review.onAcknowledged(noteId);
              onReviewed?.();
            },
            onReplied: (...change) => {
              review.onReplied(...change);
              onReviewed?.();
            },
          }}
          changeHref={clientPageHref(clientId, "plan")}
          allHref={clientPageHref(clientId, "history")}
        />
      )}

      <WeekCard
        clientId={clientId}
        digest={digest}
        overview={overview}
        today={today}
        weekStart={week.start}
      />
      <PlanCard clientId={clientId} self={self} overview={overview} today={today} />
      <div className="grid grid-cols-2 gap-3">
        <FoodCard clientId={clientId} self={self} digest={digest} today={today} />
        <WorkoutsCard clientId={clientId} today={today} />
      </div>
    </div>
  );
}

/** This week: done of target, how they feel, and each day's mark. Opens the weekly summary. */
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

  const days: StripDay[] = weekMarks({
    weekStart,
    today,
    workouts: value?.workouts ?? [],
    missed: value?.missed ?? [],
    entries: calendar?.entries ?? [],
  }).map(({ date, mark }) => {
    const day = format.dateTime(utcDate(date), { weekday: "long", timeZone: "UTC" });
    const status = mark === "none" ? null : mark === "planned" ? "upcoming" : mark;
    return {
      date,
      status,
      label: status
        ? t("dayMark", { day, status: tSchedule(`status_${status}`) })
        : t("dayNone", { day }),
    };
  });

  const readiness = value
    ? ([
        ["energy", value.readiness.energy, "primary"],
        ["soreness", value.readiness.soreness, "warning"],
      ] as const)
    : [];
  const checkedIn = readiness.some(([, score]) => score !== null);

  return (
    <Link
      href={clientPageHref(clientId, "digest")}
      aria-labelledby="hub-week"
      className={cn(cardClass, "gap-4")}
    >
      <CardHeading id="hub-week" title={t("weekHeading")} note={t("summary")} opens />
      {digest.kind === "loading" ? (
        <LoadingState rows={1} />
      ) : !value ? (
        <CardFailed />
      ) : (
        <>
          <div className="flex items-center gap-5">
            <Ring
              value={value.target ? value.completed / value.target : value.completed > 0 ? 1 : 0}
              tone={
                value.target !== null && value.completed >= value.target ? "success" : "primary"
              }
            >
              <RingNumber
                value={format.number(value.completed)}
                label={
                  value.target !== null ? t("ofTarget", { target: value.target }) : t("doneLabel")
                }
              />
            </Ring>
            <div className="flex min-w-0 flex-1 flex-col gap-3.5">
              {checkedIn ? (
                readiness.map(
                  ([key, score, tone]) =>
                    score !== null && (
                      <MeterBar
                        key={key}
                        label={t(key)}
                        note={t("ofFive", {
                          value: format.number(score, { maximumFractionDigits: 1 }),
                        })}
                        value={score / 5}
                        tone={tone}
                      />
                    ),
                )
              ) : (
                <p className="text-muted-foreground text-base">{t("noCheckIns")}</p>
              )}
            </div>
          </div>
          <WeekStrip days={days} selected={today} today={today} label={t("weekHeading")} />
        </>
      )}
    </Link>
  );
}

/** Where they are in the plan: today's or the next workout, or a day off. Opens the schedule. */
function PlanCard({
  clientId,
  self,
  overview,
  today,
}: {
  clientId: string;
  self: boolean;
  overview: Loaded<{ assignment: Overview | null }>;
  today: string;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const assignment = overview.kind === "ready" ? overview.value.assignment : null;
  const status = assignment && planStatus(assignment, today);
  const plan = assignment?.planTitle ?? "";
  const tags = status?.kind === "workout" ? (assignment?.nextUp?.muscleTags ?? []) : [];

  let caption: string | null = null;
  let title: string;
  let note: string | null = null;
  if (!status) {
    title = t("noPlan");
    note = t(self ? "noPlanBodySelf" : "noPlanBody");
  } else if (status.kind === "noDays") {
    caption = plan;
    title = t("noDays");
  } else if (status.kind === "workout") {
    caption = t(status.scheduledToday ? "planToday" : "planNext", { plan });
    title = status.title;
    note = t("minutes", { minutes: status.minutes });
  } else {
    caption = plan;
    title = t(status.doneToday ? "doneToday" : "restToday");
    // With the date: the next workout can be weeks away.
    note = status.next
      ? t("thenNext", {
          title: status.next.title,
          day: format.dateTime(utcDate(status.next.localDate), {
            weekday: "short",
            day: "numeric",
            month: "short",
            timeZone: "UTC",
          }),
        })
      : t("nothingNext");
  }

  return (
    <Link
      href={clientPageHref(clientId, "plan")}
      aria-label={t("pagePlan")}
      aria-describedby="hub-plan"
      className={cn(cardClass, "min-h-26 flex-row items-center gap-3.5")}
    >
      <div id="hub-plan" className="flex min-w-0 flex-1 flex-col gap-0.5">
        {overview.kind === "loading" ? (
          <LoadingState rows={1} />
        ) : overview.kind === "failed" ? (
          <CardFailed />
        ) : (
          <>
            {caption && (
              <span className="text-muted-foreground text-base leading-snug">{caption}</span>
            )}
            <span className="text-2xl leading-tight font-bold tracking-tight wrap-break-word">
              {title}
            </span>
            {note && <span className="text-muted-foreground text-base leading-snug">{note}</span>}
          </>
        )}
      </div>
      {tags.length > 0 && <MuscleDiagram tags={tags} className="w-28 sm:w-36" />}
      <ChevronRight className="text-muted-foreground size-4.5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** Food days this week and today's target. Opens the nutrition targets. */
function FoodCard({
  clientId,
  self,
  digest,
  today,
}: {
  clientId: string;
  self: boolean;
  digest: Loaded<Digest | null>;
  today: string;
}) {
  const t = useTranslations("ClientHub");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const targets = useLoaded(clientId, () => loadTargets(clientId, today));
  const days = digest.kind === "ready" ? digest.value?.foodLogDays : undefined;

  let body;
  if (targets.kind === "loading") body = <LoadingState rows={1} />;
  else if (targets.kind === "failed") body = <CardFailed />;
  else {
    const { dayType, training, rest } = targets.value;
    const active = dayType === "training" ? training : rest;
    body = (
      <>
        <span className="text-lg leading-snug font-semibold tabular-nums">
          {active
            ? formatEnergy(tUnits, active.kcal)
            : t(training || rest ? "noTargetToday" : self ? "noTargetsSelf" : "noTargets")}
        </span>
        {(training || rest) && (
          <span className="text-muted-foreground text-sm">
            {t(dayType === "training" ? "trainingDay" : "restDay")}
          </span>
        )}
        {active && (
          <span className="text-muted-foreground text-sm tabular-nums">
            {t("macros", {
              protein: active.proteinG,
              carbs: active.carbsG,
              fat: active.fatG,
            })}
          </span>
        )}
      </>
    );
  }
  return (
    <Link
      href={clientPageHref(clientId, "nutrition")}
      aria-label={t("pageNutrition")}
      aria-describedby="hub-food"
      className={cn(cardClass, "gap-3")}
    >
      <CardHeading title={t("foodHeading")} opens />
      <div id="hub-food" className="flex flex-1 flex-col justify-between gap-3.5">
        {days !== undefined && (
          <Ring value={days / 7} size={92} stroke={10} tone="success">
            <RingNumber value={format.number(days)} label={t("ofTarget", { target: 7 })} />
          </Ring>
        )}
        <div className="flex flex-col gap-0.5">{body}</div>
      </div>
    </Link>
  );
}

/** Workouts over the last 8 weeks and the latest one. Opens the history. */
function WorkoutsCard({ clientId, today }: { clientId: string; today: string }) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const dayWord = useDayWord();
  const history = useLoaded(clientId, () => loadLastWorkout(clientId));
  const progress = useLoaded(clientId, () => fetchClientProgress(clientId, today));
  const weeks = progress.kind === "ready" ? progress.value.weeks.slice(-8) : [];

  let body;
  if (history.kind === "loading") body = <LoadingState rows={1} />;
  else if (history.kind === "failed") body = <CardFailed />;
  else if (!history.value.last) {
    body = <span className="text-lg leading-snug font-semibold">{t("noWorkouts")}</span>;
  } else {
    const { title, localDate, prCount } = history.value.last;
    const last = t("lastWorkout", {
      title: title ?? t("untitled"),
      day: dayWord(localDate, today),
    });
    body =
      prCount > 0 ? (
        <>
          <span className="text-pr text-lg leading-snug font-semibold">
            {t("newBests", { count: prCount })}
          </span>
          <span className="text-muted-foreground text-sm">{last}</span>
        </>
      ) : (
        <span className="text-lg leading-snug font-semibold">{last}</span>
      );
  }
  return (
    <Link
      href={clientPageHref(clientId, "history")}
      aria-label={t("pageHistory")}
      aria-describedby="hub-workouts"
      className={cn(cardClass, "gap-3")}
    >
      <CardHeading title={t("workoutsHeading")} opens />
      <div id="hub-workouts" className="flex flex-1 flex-col justify-between gap-3.5">
        {weeks.length > 0 && (
          <WeekColumns
            weeks={weeks}
            label={t("weeksChartLabel", {
              counts: format.list(weeks.map((week) => format.number(week.completed))),
            })}
            className="h-23 gap-1"
          />
        )}
        <div className="flex flex-col gap-0.5">{body}</div>
      </div>
    </Link>
  );
}
