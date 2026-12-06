"use client";

import {
  type DurationExercise,
  estimateDaySeconds,
  groupWorkoutSections,
  type SectionExercise,
  type SectionGroup,
  type WorkoutSection,
} from "@formfuel/shared";
import { ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The dot color of each section; always shown beside the section's name. */
export const SECTION_DOT: Record<WorkoutSection, string> = {
  warmup: "bg-set-warmup",
  main: "bg-set-working",
  cardio: "bg-section-cardio",
  cooldown: "bg-muted-foreground",
};

/** The text color of each section's name where it stands alone (live mode). */
export const SECTION_TEXT: Record<WorkoutSection, string> = {
  warmup: "text-set-warmup",
  main: "text-set-working",
  cardio: "text-section-cardio",
  cooldown: "text-muted-foreground",
};

/**
 * A workout's sections: runs of exercises with their section, start index and estimated minutes.
 * One group means the workout has no sections worth showing.
 */
export function workoutGroups<T extends SectionExercise & DurationExercise>(
  exercises: readonly T[],
): (SectionGroup<T> & { minutes: number })[] {
  return groupWorkoutSections(exercises).map((group) => ({
    ...group,
    minutes: Math.max(1, Math.round(estimateDaySeconds(group.items) / 60)),
  }));
}

/**
 * A section's heading: its colored dot, name, exercise count and minutes. With `onToggle` it is
 * a button that shows or hides the section; collapsed, it lists the exercises' names on one line.
 */
export function SectionHeading({
  section,
  count,
  minutes,
  collapsed = false,
  names,
  onToggle,
  className,
}: {
  section: WorkoutSection;
  count: number;
  minutes: number;
  collapsed?: boolean;
  /** The exercises' names, shown under the heading while collapsed. */
  names?: readonly string[];
  onToggle?: () => void;
  className?: string;
}) {
  const t = useTranslations("WorkoutSections");
  const format = useFormatter();
  const content = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className={cn("size-2.5 shrink-0 rounded-full", SECTION_DOT[section])}
        />
        <span className="min-w-0 flex-1 truncate text-base font-bold">{t(section)}</span>
        <span className="text-muted-foreground shrink-0 text-sm font-normal tabular-nums">
          {t("meta", { count, minutes })}
        </span>
        {onToggle && (
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "text-muted-foreground size-4 shrink-0 transition-transform motion-reduce:transition-none",
              collapsed && "-rotate-90",
            )}
          />
        )}
      </span>
      {collapsed && names && names.length > 0 && (
        <span className="text-muted-foreground truncate pl-5 text-sm font-normal">
          {format.list(names, { type: "unit" })}
        </span>
      )}
    </span>
  );
  const base = "flex min-h-11 w-full items-center gap-2.5 text-left";
  if (!onToggle) {
    return <h3 className={cn(base, className)}>{content}</h3>;
  }
  return (
    <h3 className={className}>
      <Button
        type="button"
        variant="ghost"
        aria-expanded={!collapsed}
        onClick={onToggle}
        className={cn(
          base,
          "h-auto justify-start rounded-lg px-1 py-1 font-normal whitespace-normal",
        )}
      >
        {content}
      </Button>
    </h3>
  );
}
