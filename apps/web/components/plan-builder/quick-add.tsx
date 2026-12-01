"use client";

import {
  EXERCISE_LIMITS,
  formatRepRange,
  isEquipment,
  isMuscle,
  parseQuickAdd,
  type QuickAddInput,
} from "@formfuel/shared";
import { Plus, Sparkles } from "lucide-react";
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
import type { ExerciseOption } from "@/lib/plan-types";
import { cn } from "@/lib/utils";

const MAX_RESULTS = 6;

type Option = { kind: "exercise"; exercise: ExerciseOption } | { kind: "create"; name: string };

interface QuickAddProps {
  exercises: ExerciseOption[];
  disabled: boolean;
  /** Why the bar is disabled, shown under it. */
  disabledHint?: string;
  onAdd: (exercise: ExerciseOption, scheme: QuickAddInput) => void;
  /** No match, or the coach wants their own: open the custom exercise form with this name. */
  onCreate: (name: string, scheme: QuickAddInput) => void;
}

/**
 * The builder's add bar: type an exercise, optionally with its sets ("incline press 3x8-10 rir2"),
 * and press Enter. Matches names, muscles and equipment in the coach's language. The last option
 * creates a custom exercise (PRD §7.1). Built on the shadcn Combobox.
 */
export function QuickAdd({ exercises, disabled, disabledHint, onAdd, onCreate }: QuickAddProps) {
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const format = useFormatter();
  const anchor = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);

  const parsed = useMemo(() => parseQuickAdd(text), [text]);
  const query = parsed.query.toLowerCase();

  const options = useMemo<Option[]>(() => {
    if (!query) return [];
    const tokens = query.split(" ");
    const label = (m: string) => (isMuscle(m) ? tMuscle(m) : m).toLowerCase();
    const matches = exercises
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
      .map((m): Option => ({ kind: "exercise", exercise: m.ex }));
    const exact = matches.some(
      (m) => m.kind === "exercise" && m.exercise.name.toLowerCase() === query,
    );
    if (exact) return matches;
    const name = parsed.query
      .replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase())
      .slice(0, EXERCISE_LIMITS.name)
      .trim();
    return [...matches, { kind: "create", name }];
  }, [exercises, query, parsed.query, tMuscle, tEquipment]);

  const schemeLabel = [
    parsed.sets !== null && parsed.repMin !== null && parsed.repMax !== null
      ? t("cardScheme", { count: parsed.sets, reps: formatRepRange(parsed.repMin, parsed.repMax) })
      : null,
    parsed.rir !== null ? t("cardRir", { rir: parsed.rir }) : null,
  ].filter((p) => p !== null);

  function choose(option: Option) {
    if (option.kind === "exercise") onAdd(option.exercise, parsed);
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
        itemToStringLabel={(o) => (o.kind === "exercise" ? o.exercise.name : o.name)}
        isItemEqualToValue={(a, b) =>
          a.kind === b.kind &&
          (a.kind === "exercise"
            ? b.kind === "exercise" && a.exercise.id === b.exercise.id
            : b.kind === "create" && a.name === b.name)
        }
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
          <Sparkles className="text-primary size-5 shrink-0" aria-hidden="true" />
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
              option.kind === "exercise" ? (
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
                      {t("exerciseMeta", {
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
      {disabled && disabledHint && (
        <p className="text-muted-foreground px-1 text-xs">{disabledHint}</p>
      )}
    </div>
  );
}
