"use client";

import {
  supersetRangeOf,
  supersetSlotsOf,
  type SupersetMember,
  type WorkoutSection,
} from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { type ReactNode, useMemo } from "react";
import { restClock } from "@/components/live/rest-bar";

/** An exercise as the superset helpers need it. */
export interface SupersetListItem extends SupersetMember {
  name: string;
  restSeconds: number;
  /** An easy pace through the rest; in a superset the last member's applies to the round. */
  activeRest: boolean;
}

/**
 * Superset tags, rest notes and guide positions for one workout's exercises, worked out once so
 * every exercise list and guide (preview, live overview) says the same thing.
 */
export function useSupersets(exercises: readonly SupersetListItem[]) {
  const tLive = useTranslations("Live");
  const tGuide = useTranslations("WorkoutGuide");
  const tSection = useTranslations("WorkoutSections");
  const slots = useMemo(() => supersetSlotsOf(exercises), [exercises]);

  /** A1, A2... for an exercise in a superset; null for one on its own. */
  const tagOf = (index: number) =>
    supersetRangeOf(exercises, index) ? (slots[index]?.tag ?? null) : null;

  /** In a superset: straight into the next member, and rest only after the round. */
  const restNoteOf = (index: number) => {
    const range = supersetRangeOf(exercises, index);
    if (!range) return undefined;
    if (index < range.end) {
      return tGuide("supersetNoRestInto", {
        name: tLive("taggedSet", {
          tag: slots[index + 1]?.tag ?? "",
          set: exercises[index + 1]?.name ?? "",
        }),
      });
    }
    const { restSeconds: rest, activeRest } = exercises[index]!;
    if (rest <= 0) return undefined;
    return tGuide(activeRest ? "supersetRestAfterRoundActive" : "supersetRestAfterRound", {
      time: restClock(rest),
    });
  };

  /**
   * The guide's "Exercise 3 of 8" line, naming the superset tag and, in a sectioned workout,
   * the section. Undefined keeps the guide's own line.
   */
  const positionOf = (
    index: number,
    total: number,
    group?: { section: WorkoutSection; start: number; count: number },
  ) => {
    const tag = tagOf(index);
    if (group) {
      return tSection(tag ? "positionSuperset" : "position", {
        section: tSection(group.section),
        tag: tag ?? "",
        number: index - group.start + 1,
        count: group.count,
      });
    }
    return tag ? tGuide("positionSuperset", { index: index + 1, total, tag }) : undefined;
  };

  /** Names for a folded section line, tagged in a superset ("A1 Bench press"). */
  const namesOf = (start: number, count: number) =>
    exercises.slice(start, start + count).map((ex, offset) => {
      const tag = tagOf(start + offset);
      return tag ? tLive("taggedSet", { tag, set: ex.name }) : ex.name;
    });

  return { tagOf, restNoteOf, positionOf, namesOf };
}

/** The A1/A2 chip on an exercise row in a superset. */
export function SupersetTag({ tag }: { tag: string }) {
  return (
    <span className="bg-primary/15 text-primary shrink-0 rounded-full px-2 py-px text-sm leading-5 font-bold">
      {tag}
    </span>
  );
}

/**
 * List items for the exercises from `start` (`count` of them), with each superset's members in
 * one dashed block under "Superset A" and its rest after the round. Each exercise row comes from
 * `renderRow` and must be an `<li>`.
 */
export function SupersetRows({
  exercises,
  start = 0,
  count = exercises.length,
  idPrefix,
  renderRow,
}: {
  exercises: readonly SupersetListItem[];
  start?: number;
  count?: number;
  /** Unique per list (from useId), for the blocks' accessible names. */
  idPrefix: string;
  renderRow: (index: number) => ReactNode;
}) {
  const t = useTranslations("Live");
  const slots = useMemo(() => supersetSlotsOf(exercises), [exercises]);
  const rows: ReactNode[] = [];
  let index = start;
  const last = Math.min(start + count, exercises.length) - 1;
  while (index <= last) {
    const range = supersetRangeOf(exercises, index);
    if (!range) {
      rows.push(renderRow(index));
      index++;
      continue;
    }
    const from = index;
    const to = Math.min(range.end, last);
    const letter = slots[from]?.letter ?? "";
    const { restSeconds: rest, activeRest } = exercises[range.end]!;
    const titleId = `${idPrefix}-superset-${from}`;
    const members: ReactNode[] = [];
    for (let member = from; member <= to; member++) members.push(renderRow(member));
    rows.push(
      <li key={`superset:${from}`}>
        <div className="border-primary/40 flex flex-col gap-2 rounded-2xl border border-dashed p-2">
          <p className="flex flex-col px-1 pt-0.5">
            <span id={titleId} className="text-sm font-bold">
              {t("supersetTitle", { letter })}
            </span>
            <span className="text-muted-foreground text-sm">
              {rest > 0
                ? t(activeRest ? "supersetHintRestActive" : "supersetHintRest", {
                    time: restClock(rest),
                  })
                : t("supersetHintNoRest")}
            </span>
          </p>
          <ol aria-labelledby={titleId} className="flex flex-col gap-2">
            {members}
          </ol>
        </div>
      </li>,
    );
    index = to + 1;
  }
  return <>{rows}</>;
}
