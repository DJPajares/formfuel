"use client";

import {
  allGroupsInBand,
  lightestMuscleGroup,
  MUSCLE_GROUPS,
  type MuscleGroup,
  WEEKLY_SETS_BAND,
} from "@formfuel/shared";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Bars fill to this many sets. */
const SCALE = 24;
const BAND_LEFT = (WEEKLY_SETS_BAND.min / SCALE) * 100;
const BAND_WIDTH = ((WEEKLY_SETS_BAND.max - WEEKLY_SETS_BAND.min) / SCALE) * 100;

export interface WeekSuggestion {
  group: MuscleGroup;
  exerciseName: string;
  dayTitle: string;
  onAdd: () => void;
}

interface WeekOverviewProps {
  sets: Record<MuscleGroup, number>;
  weeklyTarget: number | null;
  sessions: { id: string; title: string; minutes: number }[];
  suggestion: WeekSuggestion | null;
}

function stateOf(value: number): "low" | "good" | "high" {
  if (value < WEEKLY_SETS_BAND.min) return "low";
  return value > WEEKLY_SETS_BAND.max ? "high" : "good";
}

/**
 * Week at a glance: hard sets per muscle group each week, with the 10 to 20 set band shaded, the
 * estimated length of each day, and one suggestion when a group is light. It updates as the coach
 * edits. Every bar has its number and state written beside it.
 */
export function WeekOverview({ sets, weeklyTarget, sessions, suggestion }: WeekOverviewProps) {
  const t = useTranslations("PlanBuilder");
  const tGroup = useTranslations("MuscleGroups");

  return (
    <div className="flex flex-col gap-4">
      <section className="bg-card flex flex-col gap-4 rounded-3xl border p-5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-bold">{t("weekHeading")}</h2>
          <span className="text-muted-foreground text-xs">
            {weeklyTarget === null
              ? t("weekBasisPass")
              : t("weekBasisTarget", { count: weeklyTarget })}
          </span>
        </div>
        <ul className="flex flex-col gap-3">
          {MUSCLE_GROUPS.map((group) => {
            const value = sets[group];
            const state = stateOf(value);
            return (
              <li key={group} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2.5">
                <span className="text-sm font-semibold">{tGroup(group)}</span>
                <span
                  className="bg-surface-raised relative h-2.5 overflow-hidden rounded-full"
                  aria-hidden="true"
                >
                  <span
                    className="bg-success/15 absolute inset-y-0"
                    style={{ left: `${BAND_LEFT}%`, width: `${BAND_WIDTH}%` }}
                  />
                  <span
                    className={cn(
                      "absolute inset-y-0 left-0 rounded-full motion-safe:transition-[width] motion-safe:duration-300",
                      state === "low" ? "bg-warning" : "bg-primary",
                    )}
                    style={{ width: `${Math.min(100, (value / SCALE) * 100)}%` }}
                  />
                </span>
                <span
                  className={cn(
                    "text-right text-xs",
                    state === "low" ? "text-warning" : "text-muted-foreground",
                  )}
                >
                  {t(`weekState_${state}`, { sets: value })}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground text-xs leading-relaxed">
          {t("weekExplain", { min: WEEKLY_SETS_BAND.min, max: WEEKLY_SETS_BAND.max })}
        </p>
        {suggestion && (
          <div className="bg-primary/10 flex flex-col items-start gap-2.5 rounded-2xl p-3.5">
            <p className="text-sm leading-snug">
              {t("weekTip", {
                group: tGroup(suggestion.group),
                exercise: suggestion.exerciseName,
                day: suggestion.dayTitle,
              })}
            </p>
            <Button type="button" className="h-11 gap-1.5 lg:h-9" onClick={suggestion.onAdd}>
              <Plus className="size-4" aria-hidden="true" />
              {t("weekTipAdd", { exercise: suggestion.exerciseName })}
            </Button>
          </div>
        )}
      </section>

      {sessions.length > 0 && (
        <section className="bg-card flex flex-col gap-3 rounded-3xl border p-5">
          <h2 className="text-base font-bold">{t("sessionLengthHeading")}</h2>
          <ul className="flex flex-col gap-2.5">
            {sessions.map((s) => (
              <li key={s.id} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2.5">
                <span className="truncate text-sm font-semibold">
                  {s.title || t("untitledDay")}
                </span>
                <span
                  className="bg-surface-raised relative h-2.5 overflow-hidden rounded-full"
                  aria-hidden="true"
                >
                  <span
                    className="bg-primary/70 absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${Math.min(100, (s.minutes / 90) * 100)}%` }}
                  />
                </span>
                <span className="text-muted-foreground text-right text-xs tabular-nums">
                  {t("durationShort", { minutes: s.minutes })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * The same weekly numbers as small vertical bars, for phone and tablet where there is no room for
 * the side panel. Tapping it opens the full overview.
 */
export function WeekStrip({
  sets,
  empty,
  onOpen,
}: {
  sets: Record<MuscleGroup, number>;
  /** The plan has no exercises yet, so there is nothing to judge. */
  empty: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("PlanBuilder");
  const tGroup = useTranslations("MuscleGroups");
  const light = empty ? null : lightestMuscleGroup(sets);
  const high = MUSCLE_GROUPS.find((g) => sets[g] > WEEKLY_SETS_BAND.max);
  const summary = empty
    ? t("weekStripEmpty")
    : light
      ? t("weekStripLight", { group: tGroup(light) })
      : high && !allGroupsInBand(sets)
        ? t("weekStripHigh", { group: tGroup(high) })
        : t("weekStripBalanced");

  return (
    <Button
      type="button"
      variant="outline"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="bg-card h-auto w-full items-end justify-start gap-2 rounded-2xl p-3 text-left font-normal whitespace-normal"
    >
      <span className="mr-1 flex shrink-0 flex-col self-center">
        <span className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
          {t("weekStripHeading")}
        </span>
        <span className={cn("text-sm font-semibold", light && "text-warning")}>{summary}</span>
      </span>
      {MUSCLE_GROUPS.map((group) => {
        const value = sets[group];
        const low = !empty && value < WEEKLY_SETS_BAND.min;
        return (
          <span
            key={group}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
            aria-hidden="true"
          >
            <span className="bg-surface-raised relative h-8 w-full max-w-6 overflow-hidden rounded-md">
              <span
                className={cn(
                  "absolute inset-x-0 bottom-0 rounded-md",
                  low ? "bg-warning" : "bg-primary",
                )}
                style={{ height: `${Math.min(100, (value / SCALE) * 100)}%` }}
              />
            </span>
            <span className="text-muted-foreground truncate text-[0.65rem]">
              {tGroup(`${group}Short`)}
            </span>
          </span>
        );
      })}
    </Button>
  );
}
