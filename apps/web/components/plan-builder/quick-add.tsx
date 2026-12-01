"use client";

/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/no-noninteractive-element-to-interactive-role, jsx-a11y/click-events-have-key-events -- ARIA 1.2 combobox: the input keeps focus and moves through the options with aria-activedescendant, so options take no focus or key handlers of their own, and native <datalist> can't show thumbnails or the create option. */

import {
  formatRepRange,
  isEquipment,
  isMuscle,
  parseQuickAdd,
  type QuickAddInput,
} from "@formfuel/shared";
import { Plus, Sparkles } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { Input } from "@/components/ui/input";
import type { ExerciseOption } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const MAX_RESULTS = 6;

interface QuickAddProps {
  exercises: ExerciseOption[];
  disabled: boolean;
  onAdd: (exercise: ExerciseOption, scheme: QuickAddInput) => void;
  /** No match, or the coach wants their own: open the custom exercise form with this name. */
  onCreate: (name: string, scheme: QuickAddInput) => void;
}

/**
 * The builder's add bar: type an exercise, optionally with its sets ("rdl 3x8-10 rir2"), and press
 * Enter. Matches names, muscles and equipment in the coach's language. The last option creates a
 * custom exercise (PRD §7.1). A combobox, so arrow keys move through the matches.
 */
export function QuickAdd({ exercises, disabled, onAdd, onCreate }: QuickAddProps) {
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const format = useFormatter();
  const id = useId();
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);

  const parsed = useMemo(() => parseQuickAdd(text), [text]);
  const query = parsed.query.toLowerCase();

  const matches = useMemo(() => {
    if (!query) return [];
    const tokens = query.split(" ");
    const label = (m: string) => (isMuscle(m) ? tMuscle(m) : m).toLowerCase();
    return exercises
      .map((ex) => {
        const name = ex.name.toLowerCase();
        const haystack = [
          name,
          ...ex.primaryMuscles.map(label),
          ...ex.secondaryMuscles.map(label),
          (isEquipment(ex.equipment) ? tEquipment(ex.equipment) : ex.equipment).toLowerCase(),
        ].join(" ");
        if (!tokens.every((tk) => haystack.includes(tk))) return null;
        const rank = name.startsWith(query) ? 0 : name.includes(query) ? 1 : 2;
        return { ex, rank };
      })
      .filter((m) => m !== null)
      .toSorted((a, b) => a.rank - b.rank || a.ex.name.localeCompare(b.ex.name))
      .slice(0, MAX_RESULTS)
      .map((m) => m.ex);
  }, [exercises, query, tMuscle, tEquipment]);

  const createName = parsed.query.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase());
  const canCreate = query.length > 0 && !matches.some((m) => m.name.toLowerCase() === query);
  const optionCount = matches.length + (canCreate ? 1 : 0);
  const open = focused && optionCount > 0;
  const activeIndex = Math.min(active, Math.max(0, optionCount - 1));
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  const schemeLabel = [
    parsed.sets !== null && parsed.repMin !== null && parsed.repMax !== null
      ? t("cardScheme", { count: parsed.sets, reps: formatRepRange(parsed.repMin, parsed.repMax) })
      : null,
    parsed.rir !== null ? t("cardRir", { rir: parsed.rir }) : null,
  ].filter((p) => p !== null);

  function choose(index: number) {
    const exercise = matches[index];
    if (exercise) onAdd(exercise, parsed);
    else if (canCreate) onCreate(createName, parsed);
    else return;
    setText("");
    setActive(0);
  }

  return (
    <div className="relative">
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("quickAddResults")}
          className="bg-popover absolute inset-x-0 bottom-full mb-2 flex flex-col gap-0.5 rounded-2xl border p-2 shadow-2xl shadow-black/40 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
        >
          {matches.map((ex, i) => (
            <li
              key={ex.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(i)}
              onMouseEnter={() => setActive(i)}
              className="aria-selected:bg-surface-raised flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5"
            >
              <ExerciseThumb
                primary={ex.primaryMuscles}
                secondary={ex.secondaryMuscles}
                className="h-9 w-12 rounded-lg"
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate">{ex.name}</span>
                  {ex.isCustom && (
                    <span className="text-muted-foreground shrink-0 rounded-full border px-1.5 text-xs">
                      {t("pickerYours")}
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {t("exerciseMeta", {
                    muscles: format.list(
                      ex.primaryMuscles.map((m) => (isMuscle(m) ? tMuscle(m) : m)),
                    ),
                    equipment: isEquipment(ex.equipment) ? tEquipment(ex.equipment) : ex.equipment,
                  })}
                </span>
              </span>
            </li>
          ))}
          {canCreate && (
            <li
              id={optionId(matches.length)}
              role="option"
              aria-selected={activeIndex === matches.length}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(matches.length)}
              onMouseEnter={() => setActive(matches.length)}
              className="aria-selected:bg-surface-raised flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-2.5 py-1.5"
            >
              <span
                className="bg-primary/12 text-primary flex h-9 w-12 shrink-0 items-center justify-center rounded-lg"
                aria-hidden="true"
              >
                <Plus className="size-4" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-semibold">
                  {t("quickAddCreate", { name: createName })}
                </span>
                <span className="text-muted-foreground text-xs">{t("quickAddCreateHint")}</span>
              </span>
            </li>
          )}
        </ul>
      )}

      <div
        className={cn(
          "bg-surface-raised flex h-15 items-center gap-3 rounded-2xl border pr-2.5 pl-4 shadow-xl shadow-black/25",
          "focus-within:border-primary focus-within:ring-primary/30 focus-within:ring-3",
        )}
      >
        <Sparkles className="text-primary size-5 shrink-0" aria-hidden="true" />
        <Input
          role="combobox"
          aria-label={t("quickAddLabel")}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={open ? optionId(activeIndex) : undefined}
          autoComplete="off"
          disabled={disabled}
          value={text}
          placeholder={t("quickAddPlaceholder")}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && optionCount > 0) {
              event.preventDefault();
              setActive((activeIndex + 1) % optionCount);
            } else if (event.key === "ArrowUp" && optionCount > 0) {
              event.preventDefault();
              setActive((activeIndex - 1 + optionCount) % optionCount);
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              choose(activeIndex);
            } else if (event.key === "Escape") {
              setText("");
            }
          }}
          className="h-full min-w-0 flex-1 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {schemeLabel.length > 0 && (
          <span className="bg-primary/12 text-primary shrink-0 rounded-lg px-2.5 py-1 text-sm font-medium tabular-nums">
            {format.list(schemeLabel, { type: "unit" })}
          </span>
        )}
      </div>
    </div>
  );
}
