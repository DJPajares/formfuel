"use client";

import {
  formatRepRange,
  isEquipment,
  isExerciseCategory,
  isMuscle,
  parseQuickAdd,
  type QuickAddInput,
  splitSupersetQuery,
} from "@formfuel/shared";
import { Layers, LayoutGrid, Plus, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Button } from "@/components/ui/button";
import { nameFromQuery, searchExercises } from "@/lib/exercise-search";
import type { ExerciseOption } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const MAX_RESULTS = 6;

type Option =
  | { kind: "exercise"; exercise: ExerciseOption }
  | { kind: "create"; name: string }
  | { kind: "superset"; exercises: ExerciseOption[] };

interface QuickAddProps {
  exercises: ExerciseOption[];
  disabled: boolean;
  /** Why the bar is disabled, shown under it. */
  disabledHint?: string;
  onAdd: (exercise: ExerciseOption, scheme: QuickAddInput) => void;
  /** No match, or the coach wants their own: open the custom exercise form with this name. */
  onCreate: (name: string, scheme: QuickAddInput) => void;
  /** Opens the exercise picker, to browse by muscle and pick several. */
  onBrowse: () => void;
  /** How many more exercises the session can hold. */
  room: number;
  /** Opens the picker to pick a new superset's exercises. */
  onSuperset: () => void;
  /** "incline press + push-up 3x8-10": the matched exercises as one superset. */
  onAddSuperset: (exercises: ExerciseOption[], scheme: QuickAddInput) => void;
}

/**
 * The builder's add bar: type an exercise, optionally with its sets ("incline press 3x8-10 rir2"),
 * and press Enter. Matches names, muscles, equipment and category in the coach's language. The last
 * option creates a custom exercise (PRD §7.1). Built on the shadcn Combobox.
 */
export function QuickAdd({
  exercises,
  disabled,
  disabledHint,
  onAdd,
  onCreate,
  onBrowse,
  room,
  onSuperset,
  onAddSuperset,
}: QuickAddProps) {
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const tCategory = useTranslations("ExerciseCategories");
  const format = useFormatter();
  const anchor = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  const parsed = useMemo(() => parseQuickAdd(text), [text]);
  const query = parsed.query.toLowerCase();

  const labels = useMemo(
    () => ({
      muscle: (m: string) => (isMuscle(m) ? tMuscle(m) : m),
      equipment: (e: string) => (isEquipment(e) ? tEquipment(e) : e),
      category: (c: string) => (isExerciseCategory(c) ? tCategory(c) : tCategory("strength")),
    }),
    [tMuscle, tEquipment, tCategory],
  );

  // "a + b": each name's best match, as one superset; the first name not found, if any.
  const supersetMatch = useMemo(() => {
    const names = splitSupersetQuery(parsed.query);
    if (!names) return null;
    const picks = names.reduce<(ExerciseOption | null)[]>(
      (list, name) => [
        ...list,
        searchExercises(exercises, name.toLowerCase(), labels).find((ex) => !list.includes(ex)) ??
          null,
      ],
      [],
    );
    const missingAt = picks.indexOf(null);
    if (missingAt >= 0) return { exercises: null, missing: names[missingAt] ?? "" };
    return { exercises: picks.filter((ex) => ex !== null), missing: null };
  }, [exercises, parsed.query, labels]);

  const options = useMemo<Option[]>(() => {
    if (!query) return [];
    if (supersetMatch) {
      // Offered only when the session has room for all of them.
      return supersetMatch.exercises && supersetMatch.exercises.length <= room
        ? [{ kind: "superset", exercises: supersetMatch.exercises }]
        : [];
    }
    const matches = searchExercises(exercises, query, labels)
      .slice(0, MAX_RESULTS)
      .map((exercise): Option => ({ kind: "exercise", exercise }));
    const exact = matches.some(
      (m) => m.kind === "exercise" && m.exercise.name.toLowerCase() === query,
    );
    if (exact) return matches;
    return [...matches, { kind: "create", name: nameFromQuery(parsed.query) }];
  }, [exercises, query, parsed.query, labels, supersetMatch, room]);

  const schemeLabel = [
    parsed.sets !== null && parsed.repMin !== null && parsed.repMax !== null
      ? t("cardScheme", { count: parsed.sets, reps: formatRepRange(parsed.repMin, parsed.repMax) })
      : null,
    // A superset shares rounds and reps; effort stays each exercise's own.
    parsed.rir !== null && !supersetMatch ? t("cardRir", { rir: parsed.rir }) : null,
  ].filter((p) => p !== null);

  function choose(option: Option) {
    if (option.kind === "exercise") onAdd(option.exercise, parsed);
    else if (option.kind === "superset") onAddSuperset(option.exercises, parsed);
    else onCreate(option.name, parsed);
    setText("");
    setOpen(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Combobox<Option>
        items={options}
        filter={null}
        value={null}
        onValueChange={(option) => {
          if (option) choose(option);
        }}
        inputValue={text}
        onInputValueChange={(value, details) => {
          // Choosing an option would write its label into the input; the bar clears instead.
          if (details.reason === "item-press") return;
          // Escape closes an open list first and keeps the text (combobox pattern).
          if (details.reason === "escape-key" && open) return;
          setText(value);
        }}
        open={open && options.length > 0}
        onOpenChange={setOpen}
        itemToStringLabel={(o) =>
          o.kind === "exercise"
            ? o.exercise.name
            : o.kind === "superset"
              ? o.exercises.map((ex) => ex.name).join(" + ")
              : o.name
        }
        isItemEqualToValue={(a, b) => optionKey(a) === optionKey(b)}
        autoHighlight
        disabled={disabled}
      >
        <div
          ref={anchor}
          className={cn(
            "bg-surface-raised flex h-15 items-center gap-3 rounded-2xl border pr-2.5 pl-4 shadow-xl shadow-black/25",
            "focus-within:border-primary focus-within:ring-primary/30 focus-within:ring-3",
          )}
        >
          <Search className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
          <ComboboxInput
            showTrigger={false}
            aria-label={t("quickAddLabel")}
            placeholder={t("quickAddPlaceholder")}
            disabled={disabled}
            className="h-full min-w-0 flex-1 border-0 bg-transparent shadow-none ring-0! has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent [&_input]:px-0 [&_input]:text-base"
          />
          {schemeLabel.length > 0 && (
            <span className="bg-primary/12 text-primary shrink-0 rounded-lg px-2.5 py-1 text-sm font-medium tabular-nums">
              {format.list(schemeLabel, { type: "unit" })}
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1.5 rounded-xl px-2.5 sm:px-3"
            disabled={disabled || room < 2}
            aria-label={t("addSupersetLabel")}
            onClick={onSuperset}
          >
            <Layers className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline" aria-hidden="true">
              {t("addSuperset")}
            </span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1.5 rounded-xl px-2.5 sm:px-3"
            disabled={disabled}
            onClick={onBrowse}
          >
            <LayoutGrid className="size-4" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{t("browseExercises")}</span>
          </Button>
        </div>
        <ComboboxContent
          anchor={anchor}
          side="top"
          sideOffset={8}
          aria-label={t("quickAddResults")}
          className="bg-popover min-w-(--anchor-width) rounded-2xl border shadow-2xl shadow-black/40"
        >
          <ComboboxList className="flex flex-col gap-0.5 p-2">
            {(option: Option) =>
              option.kind === "superset" ? (
                <ComboboxItem
                  key="superset"
                  value={option}
                  className="data-highlighted:bg-surface-raised min-h-14 gap-3 rounded-xl px-2.5 py-1.5 data-highlighted:text-inherit"
                >
                  <span
                    className="bg-primary/12 text-primary flex h-9 w-12 shrink-0 items-center justify-center rounded-lg"
                    aria-hidden="true"
                  >
                    <Layers className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-sm font-semibold">
                      {t("quickAddSuperset", {
                        names: option.exercises.map((ex) => ex.name).join(" + "),
                      })}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {t("quickAddSupersetHint")}
                    </span>
                  </span>
                </ComboboxItem>
              ) : option.kind === "exercise" ? (
                <ComboboxItem
                  key={option.exercise.id}
                  value={option}
                  className="data-highlighted:bg-surface-raised min-h-14 gap-3 rounded-xl px-2.5 py-1.5 data-highlighted:text-inherit"
                >
                  <ExerciseThumb
                    primary={option.exercise.primaryMuscles}
                    secondary={option.exercise.secondaryMuscles}
                    className="h-9 w-12 rounded-lg"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{option.exercise.name}</span>
                      {option.exercise.isCustom && (
                        <span className="text-muted-foreground shrink-0 rounded-full border px-1.5 text-xs">
                          {t("pickerYours")}
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground truncate text-xs">
                      {t("pickerExerciseMeta", {
                        category: isExerciseCategory(option.exercise.category)
                          ? tCategory(option.exercise.category)
                          : tCategory("strength"),
                        muscles: format.list(
                          option.exercise.primaryMuscles.map((m) => (isMuscle(m) ? tMuscle(m) : m)),
                        ),
                        equipment: isEquipment(option.exercise.equipment)
                          ? tEquipment(option.exercise.equipment)
                          : option.exercise.equipment,
                      })}
                    </span>
                  </span>
                </ComboboxItem>
              ) : (
                <ComboboxItem
                  key="create"
                  value={option}
                  className="data-highlighted:bg-surface-raised min-h-14 gap-3 rounded-xl px-2.5 py-1.5 data-highlighted:text-inherit"
                >
                  <span
                    className="bg-primary/12 text-primary flex h-9 w-12 shrink-0 items-center justify-center rounded-lg"
                    aria-hidden="true"
                  >
                    <Plus className="size-4" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold">
                      {t("quickAddCreate", { name: option.name })}
                    </span>
                    <span className="text-muted-foreground text-xs">{t("quickAddCreateHint")}</span>
                  </span>
                </ComboboxItem>
              )
            }
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      {/* Always mounted, so screen readers announce the message when it appears. */}
      <p className="text-muted-foreground px-1 text-xs empty:hidden" aria-live="polite">
        {supersetMatch?.missing
          ? t("quickAddSupersetNoMatch", { name: supersetMatch.missing })
          : supersetMatch?.exercises && supersetMatch.exercises.length > room
            ? t("quickAddSupersetNoRoom", { count: room })
            : null}
      </p>
      {disabled && disabledHint && (
        <p className="text-muted-foreground px-1 text-xs">{disabledHint}</p>
      )}
    </div>
  );
}

function optionKey(option: Option): string {
  if (option.kind === "exercise") return `exercise:${option.exercise.id}`;
  if (option.kind === "superset")
    return `superset:${option.exercises.map((ex) => ex.id).join(",")}`;
  return `create:${option.name}`;
}
