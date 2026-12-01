"use client";

import { addDays, type LoadUnit, toLocalDateString, weekOf } from "@formfuel/shared";
import { ChevronLeft, ChevronRight, Trophy, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatLoad } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Readiness {
  energy: number | null;
  soreness: number | null;
  checks: number;
}

interface Digest {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number | null;
  workouts: {
    id: string;
    localDate: string;
    title: string | null;
    completed: boolean;
    readinessEnergy: number | null;
    readinessSoreness: number | null;
    prCount: number;
    painFlags: number;
  }[];
  prs: {
    exerciseId: string;
    exerciseName: string;
    kind: "load" | "e1rm" | "reps";
    loadKg: number;
    reps: number;
    value: number;
    previous: number;
    localDate: string;
    sessionId: string;
  }[];
  painFlags: { total: number; open: number };
  readiness: Readiness;
  previousReadiness: Readiness;
  foodLogDays: number;
}

async function fetchDigest(clientId: string, week: string): Promise<Digest | null> {
  try {
    const res = await api.clients[":clientId"].digest.$get({
      param: { clientId },
      query: { week },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

const utcDate = (localDate: string) => new Date(`${localDate}T00:00:00Z`);

/**
 * One week of a client at a glance (PRD §18): workouts against the target that week had, PRs,
 * pain flags, readiness against the week before, and days with food logged. Starts on this week;
 * earlier weeks are a tap back.
 */
export function WeeklyDigest({ clientId, unit }: { clientId: string; unit: LoadUnit }) {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const id = useId();
  const thisWeek = weekOf(toLocalDateString()).start;
  const [week, setWeek] = useState(thisWeek);
  const [attempt, setAttempt] = useState(0);
  // The latest answer, for the request it answered: an older week's shows as loading.
  const key = `${clientId}:${week}:${attempt}`;
  const [result, setResult] = useState<{ key: string; digest: Digest | null } | null>(null);
  // undefined while loading; null when the load failed.
  const digest = result?.key === key ? result.digest : undefined;

  useEffect(() => {
    let active = true;
    void fetchDigest(clientId, week).then((next) => {
      if (active) setResult({ key, digest: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, week, key]);

  const range = format.dateTimeRange(utcDate(week), utcDate(addDays(week, 6)), {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const isThisWeek = week === thisWeek;

  let body;
  if (digest === undefined) body = <LoadingState rows={2} />;
  else if (digest === null) {
    body = (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  } else {
    body = <DigestBody digest={digest} unit={unit} />;
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h3 id={`${id}-title`} className="text-base font-semibold">
            {t("heading")}
          </h3>
          <p aria-live="polite" className="text-muted-foreground text-sm tabular-nums">
            {isThisWeek ? t("thisWeek", { range }) : range}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={t("previousWeek")}
            onClick={() => setWeek((current) => addDays(current, -7))}
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={t("nextWeek")}
            disabled={isThisWeek}
            onClick={() => setWeek((current) => addDays(current, 7))}
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {body}
    </section>
  );
}

function DigestBody({ digest, unit }: { digest: Digest; unit: LoadUnit }) {
  const t = useTranslations("Digest");
  const ts = useTranslations("ClientSessions");
  const format = useFormatter();
  const load = (kg: number) => formatLoad(format, kg, unit);
  const score = (value: number) => format.number(value, { maximumFractionDigits: 1 });
  const day = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  const { readiness, previousReadiness: before } = digest;
  const readinessLines = [
    { key: "energy", label: "energyAvg", now: readiness.energy, last: before.energy },
    { key: "soreness", label: "sorenessAvg", now: readiness.soreness, last: before.soreness },
  ] as const;

  const stats = [
    {
      label: t("workouts"),
      value:
        digest.target === null
          ? format.number(digest.completed)
          : t("ofTarget", { done: digest.completed, target: digest.target }),
      note: digest.target === null ? t("noTarget") : null,
      met: digest.target !== null && digest.completed >= digest.target,
    },
    { label: t("prs"), value: format.number(digest.prs.length), note: null, met: false },
    {
      label: t("painFlags"),
      value: format.number(digest.painFlags.total),
      note: digest.painFlags.open > 0 ? t("openFlags", { count: digest.painFlags.open }) : null,
      danger: digest.painFlags.open > 0,
      met: false,
    },
    {
      label: t("foodDays"),
      value: t("ofDays", { days: digest.foodLogDays }),
      note: null,
      met: false,
    },
  ];

  return (
    <div className="bg-surface @container flex flex-col gap-4 rounded-lg border p-4">
      <dl className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground text-sm">{stat.label}</dt>
            <dd className={cn("text-xl font-semibold tabular-nums", stat.met && "text-success")}>
              {stat.value}
            </dd>
            {stat.note && (
              <dd className={cn("text-sm", stat.danger ? "text-danger" : "text-muted-foreground")}>
                {stat.note}
              </dd>
            )}
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-1">
        <h4 className="text-sm font-medium">{t("readiness")}</h4>
        <p className="text-muted-foreground text-sm">{t("readinessScale")}</p>
        {readiness.checks === 0 ? (
          <p className="text-muted-foreground text-base md:text-sm">{t("noReadiness")}</p>
        ) : (
          <ul className="text-muted-foreground flex flex-col text-base tabular-nums md:text-sm">
            {readinessLines.map((line) =>
              line.now === null ? null : (
                <li key={line.key}>
                  {line.last === null
                    ? t(line.label, { value: score(line.now) })
                    : t("withLastWeek", {
                        now: t(line.label, { value: score(line.now) }),
                        last: score(line.last),
                      })}
                </li>
              ),
            )}
          </ul>
        )}
      </div>

      {digest.workouts.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">{t("days")}</h4>
          <ul className="flex flex-col divide-y">
            {digest.workouts.map((workout) => (
              <li
                key={workout.id}
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2"
              >
                <span className="min-w-0 text-base tabular-nums md:text-sm">
                  {t(workout.completed ? "workoutLine" : "workoutLineOpen", {
                    day: day(workout.localDate),
                    title: workout.title ?? ts("untitled"),
                  })}
                </span>
                <span className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm whitespace-nowrap tabular-nums">
                  {workout.readinessEnergy !== null && (
                    <span>{t("energyShort", { value: workout.readinessEnergy })}</span>
                  )}
                  {workout.readinessSoreness !== null && (
                    <span>{t("sorenessShort", { value: workout.readinessSoreness })}</span>
                  )}
                  {workout.prCount > 0 && (
                    <span className="text-foreground flex items-center gap-1">
                      <Trophy className="text-pr size-4" aria-hidden="true" />
                      {ts("prCount", { count: workout.prCount })}
                    </span>
                  )}
                  {workout.painFlags > 0 && (
                    <span className="text-danger flex items-center gap-1">
                      <TriangleAlert className="size-4" aria-hidden="true" />
                      {t("painCount", { count: workout.painFlags })}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {digest.prs.length > 0 && (
        <div className="flex flex-col gap-1">
          <h4 className="text-sm font-medium">{t("prs")}</h4>
          <ul className="flex flex-col gap-1 text-base md:text-sm">
            {digest.prs.map((pr) => {
              const exercise = pr.exerciseName;
              const line =
                pr.kind === "load"
                  ? ts("prLoad", { exercise, value: load(pr.value) })
                  : pr.kind === "e1rm"
                    ? ts("prE1rm", { exercise, value: load(pr.value) })
                    : pr.loadKg === 0
                      ? ts("prRepsBodyweight", { exercise, reps: pr.reps })
                      : ts("prReps", { exercise, reps: pr.reps, load: load(pr.loadKg) });
              return (
                <li key={`${pr.sessionId}:${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}>
                  {t("prLine", { day: day(pr.localDate), line })}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
