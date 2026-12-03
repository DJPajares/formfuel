"use client";

import { formatRepRange } from "@formfuel/shared";
import { Play } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { restClock } from "@/components/live/rest-bar";
import { ErrorState, LoadingState } from "@/components/states";
import { buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { type DayLoad, loadWorkoutDay } from "@/lib/workout-day";

/** A workout to preview: its exercises, read through the offline workout-day cache. */
export interface WorkoutPreview {
  /** Null once its plan day was deleted: there are no exercises to show. */
  dayId: string | null;
  title: string;
  /** The line above the title ("Day 2 · ~45 min", or the date). */
  meta: string;
  /** Shown under the title, such as the workout's status. */
  status?: ReactNode;
  /** The button at the end, or none when it can't be started (a finished workout). */
  start: { href: string; label: string; ariaLabel?: string } | null;
  /** What shows when there are no exercises to read (no `dayId`). */
  removedText?: string;
}

/** A workout's exercises in a sheet (bottom on phones, beside from tablets up), with Start. */
export function WorkoutPreviewSheet({
  clientId,
  target,
  onOpenChange,
}: {
  clientId: string | null;
  target: WorkoutPreview | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("PlanPage");
  const [attempt, setAttempt] = useState(0);
  const dayId = target?.dayId ?? null;
  const key = clientId && dayId ? `${clientId}:${dayId}:${attempt}` : null;
  const [loaded, setLoaded] = useState<{ key: string; result: DayLoad } | null>(null);
  const result = key && loaded?.key === key ? loaded.result : undefined;

  useEffect(() => {
    if (!clientId || !dayId || !key) return;
    let active = true;
    void loadWorkoutDay(clientId, dayId).then((next) => {
      if (active) setLoaded({ key, result: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, dayId, key]);

  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        desktop="right"
        scrollable
        className={FOOD_SHEET_CLASS}
        closeLabel={t("previewClose")}
      >
        {target && (
          <div className="flex flex-col gap-4 px-4 pt-4">
            <SheetHeader className="p-0 pr-12 text-left">
              <SheetDescription className="text-primary text-sm font-semibold tracking-wider uppercase tabular-nums">
                {target.meta}
              </SheetDescription>
              <SheetTitle className="text-xl font-bold tracking-tight">{target.title}</SheetTitle>
            </SheetHeader>

            {target.status}

            {!target.dayId && (
              <p className="text-muted-foreground py-4 text-center text-base md:text-sm">
                {target.removedText ?? t("previewRemoved")}
              </p>
            )}

            {target.dayId && result === undefined && <LoadingState rows={3} />}

            {result && result.kind !== "ready" && (
              <ErrorState
                title={t("previewLoadFailedTitle")}
                description={t("previewLoadFailedBody")}
                onRetry={() => setAttempt((n) => n + 1)}
              />
            )}

            {result?.kind === "ready" &&
              (result.day.exercises.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-base md:text-sm">
                  {t("previewEmpty")}
                </p>
              ) : (
                <ol className="flex flex-col gap-2.5">
                  {result.day.exercises.map((ex, idx) => {
                    const warmups = ex.sets.filter((s) => s.setType === "warmup").length;
                    const working = ex.sets.filter((s) => s.setType === "working");
                    const drops = ex.sets.filter((s) => s.setType === "drop").length;
                    const repMin =
                      working.length > 0 ? Math.min(...working.map((s) => s.repMin)) : null;
                    const repMax =
                      working.length > 0 ? Math.max(...working.map((s) => s.repMax)) : null;
                    const repText =
                      repMin !== null && repMax !== null ? formatRepRange(repMin, repMax) : null;

                    return (
                      <li
                        key={`${ex.exerciseId}:${ex.position}`}
                        className="bg-surface flex items-center justify-between gap-3 rounded-xl border p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-base font-semibold md:text-sm">
                            {t("exerciseRow", { index: idx + 1, name: ex.name })}
                          </div>
                          <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-2.5 text-sm tabular-nums">
                            {warmups > 0 && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-warmup size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("warmupSets", { count: warmups })}
                              </span>
                            )}
                            {working.length > 0 && repText && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-working size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("workingSets", { count: working.length, reps: repText })}
                              </span>
                            )}
                            {drops > 0 && (
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="bg-set-drop size-2 rounded-full"
                                  aria-hidden="true"
                                />
                                {t("dropSets", { count: drops })}
                              </span>
                            )}
                          </div>
                        </div>
                        {ex.restSeconds > 0 && (
                          <span className="bg-surface-raised text-muted-foreground shrink-0 rounded-full px-2.5 py-0.5 text-sm tabular-nums">
                            {t("restShort", { time: restClock(ex.restSeconds) })}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              ))}

            {target.start && (
              <Link
                href={target.start.href}
                aria-label={target.start.ariaLabel}
                onClick={() => onOpenChange(false)}
                className={buttonVariants({
                  size: "lg",
                  className:
                    "focus-visible:ring-offset-surface h-12 w-full gap-2 rounded-full text-base font-semibold focus-visible:ring-offset-2 motion-safe:active:scale-[0.99]",
                })}
              >
                <Play className="size-4" aria-hidden="true" />
                {target.start.label}
              </Link>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
