"use client";

import {
  type GymStatus,
  statusAt,
  EQUIPMENT,
  type EquipmentFilter,
  EQUIPMENT_FILTER_GROUPS,
  EXERCISE_CATEGORIES,
  type ExerciseCategory,
  formatRepRange,
  isEquipment,
  isEquipmentFilter,
  isExerciseCategory,
  isMuscle,
  type LoadUnit,
  MUSCLE_GROUPS,
  type MuscleGroup,
  parseQuickAdd,
  type QuickAddInput,
} from "@formfuel/shared";
import { Plus, RotateCcw, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type RefObject, useId, useMemo, useRef, useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { LastTimeNote, useClientAvailability } from "@/components/plan-builder/last-time";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { useWide } from "@/components/plan-builder/session-editor";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DEFAULT_SUPERSET_SETUP,
  SupersetRestField,
  SupersetSchemeFields,
  type SupersetSetup,
} from "@/components/plan-builder/superset-scheme";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { nameFromQuery, searchExercises } from "@/lib/exercise-search";
import type { ExerciseOption } from "@/lib/plan-types";
import { cn } from "@/lib/utils";
import { MuscleZoom } from "@/components/muscle-zoom";

const ALL = "all";
/** The most exercises one superset made in the picker holds. */
export const SUPERSET_MAX = 4;

export type PickerMode = "single" | "superset";
const EQUIPMENT_GROUP_KEYS = Object.keys(
  EQUIPMENT_FILTER_GROUPS,
) as (keyof typeof EQUIPMENT_FILTER_GROUPS)[];

interface PickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: readonly ExerciseOption[];
  recentIds: readonly string[];
  /** How many more exercises the session can hold. */
  room: number;
  unit: LoadUnit;
  clientId: string | null;
  sessionTitle: string;
  /** One by one, or picked in order as one new superset. */
  mode: PickerMode;
  onModeChange: (mode: PickerMode) => void;
  /** Adding to an existing superset: its letter and how many exercises it has. */
  target: { letter: string; count: number } | null;
  /** The letter a new superset gets ("B" when the day has Superset A). */
  nextLetter: string;
  onAdd: (chosen: ExerciseOption[], scheme: QuickAddInput) => void;
  onAddSuperset: (chosen: ExerciseOption[], setup: SupersetSetup) => void;
  onCreate: (name: string, scheme: QuickAddInput) => void;
}

/**
 * Find and add exercises: search (sets typed with it, "row 3x10", apply to each), filter by
 * category, muscle group, and equipment (including Free weights and Machines & cables), start from
 * Recent, and pick several at once. Desktop previews the exercise beside the list, with what the
 * client did last time. The last row always creates a custom exercise. A bottom sheet on phone, a
 * dialog from tablet up.
 */
export function ExercisePicker({ open, onOpenChange, sessionTitle, ...props }: PickerProps) {
  const t = useTranslations("PlanBuilder");
  const searchRef = useRef<HTMLInputElement | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        // Straight to the search field; on touch, wait for a tap so the keyboard doesn't cover the list.
        initialFocus={() =>
          window.matchMedia("(pointer: coarse)").matches ? true : searchRef.current
        }
        closeLabel={t("pickerClose")}
        className="bg-surface h-[94dvh] gap-0 rounded-t-3xl p-0 md:h-[min(46rem,90dvh)] md:max-w-5xl"
      >
        <SheetTitle className="px-4 pt-4 pr-16 pb-3 text-lg font-bold md:px-5">
          {props.target
            ? t("pickerAddToSupersetTitle", { letter: props.target.letter })
            : props.mode === "superset"
              ? t("pickerSupersetTitle", { title: sessionTitle })
              : t("pickerTitle", { title: sessionTitle })}
        </SheetTitle>
        <PickerBody {...props} searchRef={searchRef} />
      </SheetContent>
    </Sheet>
  );
}

function PickerBody({
  options,
  recentIds,
  room,
  unit,
  clientId,
  mode,
  onModeChange,
  target,
  nextLetter,
  onAdd,
  onAddSuperset,
  onCreate,
  searchRef,
}: Omit<PickerProps, "open" | "onOpenChange" | "sessionTitle"> & {
  searchRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useTranslations("PlanBuilder");
  const tMuscle = useTranslations("Muscles");
  const tGroup = useTranslations("MuscleGroups");
  const tEquipment = useTranslations("Equipment");
  const tEquipmentGroup = useTranslations("EquipmentGroups");
  const tCategory = useTranslations("ExerciseCategories");
  const format = useFormatter();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<ExerciseCategory | null>(null);
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<EquipmentFilter | null>(null);
  /** Picked exercises, in the order picked: they're added in that order. */
  const [picked, setPicked] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [setup, setSetup] = useState<SupersetSetup>(DEFAULT_SUPERSET_SETUP);
  // The client's gyms (read-only): narrow to what they can do at one of them.
  const clientAvailability = useClientAvailability(clientId);
  const clientGyms = clientAvailability?.gyms ?? [];
  const [gymFilter, setGymFilter] = useState<string | null>(null);
  const gym = clientGyms.find((g) => g.id === gymFilter) ?? null;
  const gymStatus = (id: string): GymStatus =>
    gym ? statusAt(clientAvailability?.byExercise.get(id), gym.id) : "unknown";
  const wide = useWide();
  // A superset needs room for two.
  const superset = mode === "superset" && target === null && room >= 2;
  // A superset holds 2 to 4 here; adding to one fills it up to 4.
  const limit = superset
    ? Math.min(room, SUPERSET_MAX)
    : target
      ? Math.min(room, SUPERSET_MAX - target.count)
      : room;

  const parsed = useMemo(() => parseQuickAdd(text), [text]);
  const query = parsed.query.trim();
  const browsing = !query && category === null && group === null && equipment === null;
  const hasFilters = category !== null || group !== null || equipment !== null;
  const recent = useMemo(
    () =>
      recentIds
        .map((id) => options.find((o) => o.id === id))
        .filter((o): o is ExerciseOption => o !== undefined),
    [options, recentIds],
  );
  const results = useMemo(
    () =>
      searchExercises(
        options,
        query,
        {
          muscle: (m) => (isMuscle(m) ? tMuscle(m) : m),
          equipment: (e) => (isEquipment(e) ? tEquipment(e) : e),
          category: (c) => (isExerciseCategory(c) ? tCategory(c) : tCategory("strength")),
        },
        { category, group, equipment },
      ),
    [options, query, category, group, equipment, tMuscle, tEquipment, tCategory],
  );
  // With a gym picked, ones the client can do there come first and ones they can't go last.
  const rank = { yes: 0, unknown: 1, no: 2 } as const;
  const byGym = (items: ExerciseOption[]) =>
    gym ? items.toSorted((a, b) => rank[gymStatus(a.id)] - rank[gymStatus(b.id)]) : items;
  // Browsing: Recent first, then the whole library. Searching or filtering: the matches.
  const unsortedSections = browsing
    ? [
        ...(recent.length > 0 ? [{ heading: t("pickerRecent"), items: recent }] : []),
        { heading: t("pickerAll"), items: results },
      ]
    : [{ heading: t("pickerMatches", { count: results.length }), items: results }];
  const sections = unsortedSections.map((section) => ({ ...section, items: byGym(section.items) }));
  const listId = useId();
  const active = options.find((o) => o.id === activeId) ?? sections[0]?.items[0] ?? null;
  const pickedOptions = picked
    .map((id) => options.find((o) => o.id === id))
    .filter((o): o is ExerciseOption => o !== undefined);
  const full = picked.length >= limit;
  const createName = nameFromQuery(parsed.query);

  const muscleItems = [
    { value: ALL, label: t("pickerAllMuscles") },
    ...MUSCLE_GROUPS.map((g) => ({ value: g, label: tGroup(g) })),
  ];
  const equipmentItems = [
    { value: ALL, label: t("pickerAllEquipment") },
    ...EQUIPMENT_GROUP_KEYS.map((g) => ({ value: g, label: tEquipmentGroup(g) })),
    ...EQUIPMENT.map((e) => ({ value: e, label: tEquipment(e) })),
  ];

  const schemeLabel = [
    parsed.sets !== null && parsed.repMin !== null && parsed.repMax !== null
      ? t("cardScheme", { count: parsed.sets, reps: formatRepRange(parsed.repMin, parsed.repMax) })
      : null,
    parsed.rir !== null ? t("cardRir", { rir: parsed.rir }) : null,
  ].filter((p) => p !== null);
  const scheme = schemeLabel.length > 0 ? format.list(schemeLabel, { type: "unit" }) : null;

  function toggle(id: string, on: boolean) {
    setPicked((current) =>
      on
        ? current.includes(id) || current.length >= limit
          ? current
          : [...current, id]
        : current.filter((p) => p !== id),
    );
    setActiveId(id);
  }

  /** Enter adds what's ticked; with nothing ticked it does nothing. */
  function submit() {
    if (superset) {
      if (pickedOptions.length >= 2) onAddSuperset(pickedOptions, setup);
    } else if (pickedOptions.length > 0) onAdd(pickedOptions, parsed);
  }

  function changeMode(next: PickerMode) {
    onModeChange(next);
    // A superset takes up to 4, in the order picked.
    if (next === "superset") setPicked((current) => current.slice(0, Math.min(room, SUPERSET_MAX)));
  }

  function clearFilters() {
    setCategory(null);
    setGroup(null);
    setEquipment(null);
  }

  const meta = (option: ExerciseOption) =>
    t("pickerExerciseMeta", {
      category: isExerciseCategory(option.category)
        ? tCategory(option.category)
        : tCategory("strength"),
      muscles: format.list(option.primaryMuscles.map((m) => (isMuscle(m) ? tMuscle(m) : m))),
      equipment: isEquipment(option.equipment) ? tEquipment(option.equipment) : option.equipment,
    });

  const createButton = (
    <Button
      type="button"
      variant="outline"
      className="text-primary hover:text-primary h-auto min-h-12 w-full justify-start gap-3 rounded-xl border-dashed px-2.5 py-2 text-left whitespace-normal"
      disabled={room <= 0}
      onClick={() => onCreate(createName, parsed)}
    >
      <span
        aria-hidden="true"
        className="bg-primary/12 flex h-9 w-12 shrink-0 items-center justify-center rounded-lg"
      >
        <Plus className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-semibold">
          {createName ? t("quickAddCreate", { name: createName }) : t("pickerCreate")}
        </span>
        <span className="text-muted-foreground text-xs font-normal">{t("quickAddCreateHint")}</span>
      </span>
    </Button>
  );

  return (
    <>
      <div className="flex flex-col gap-2.5 border-b px-4 pb-3 md:px-5">
        {target === null && room >= 2 && (
          <ToggleGroup
            aria-label={t("pickerModeLabel")}
            value={[mode]}
            onValueChange={(value: string[]) => {
              if (value[0] === "single" || value[0] === "superset") changeMode(value[0]);
            }}
            className="bg-background grid w-full grid-cols-2 gap-1 rounded-xl border p-1 md:w-80"
          >
            <ToggleGroupItem
              value="single"
              className="aria-pressed:bg-primary aria-pressed:text-primary-foreground h-10 rounded-lg text-sm font-semibold lg:h-8"
            >
              {t("pickerModeSingle")}
            </ToggleGroupItem>
            <ToggleGroupItem
              value="superset"
              className="aria-pressed:bg-primary aria-pressed:text-primary-foreground h-10 rounded-lg text-sm font-semibold lg:h-8"
            >
              {t("pickerModeSuperset")}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <div className="bg-background focus-within:border-primary focus-within:ring-primary/30 flex h-12 items-center gap-2.5 rounded-xl border px-3 focus-within:ring-3">
          <Search className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          <Input
            ref={searchRef}
            type="search"
            enterKeyHint="search"
            aria-label={t("pickerSearchLabel")}
            placeholder={t("pickerSearchPlaceholder")}
            className="h-full min-w-0 flex-1 border-0 bg-transparent px-0 text-base shadow-none focus-visible:ring-0 dark:bg-transparent"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                submit();
              }
            }}
          />
          {scheme && !superset && (
            <span className="bg-primary/12 text-primary shrink-0 rounded-lg px-2.5 py-1 text-sm font-medium tabular-nums">
              {scheme}
            </span>
          )}
        </div>

        {/* Row 2: 5 Primary Category Pills */}
        <ScrollShadow orientation="horizontal" className="-mx-4 px-4 py-1 md:mx-0 md:px-0">
          <fieldset className="flex w-max items-center gap-1.5 border-0 p-0 md:w-auto md:flex-wrap">
            <legend className="sr-only">{t("pickerCategoryLabel")}</legend>
            {([null, ...EXERCISE_CATEGORIES] as const).map((item) => {
              const selected = category === item;
              return (
                <Button
                  key={item ?? ALL}
                  type="button"
                  variant={selected ? "default" : "outline"}
                  aria-pressed={selected}
                  className="h-11 shrink-0 rounded-full px-3.5 text-sm font-semibold lg:h-9"
                  onClick={() => setCategory(item)}
                >
                  {item === null ? t("pickerAllCategories") : tCategory(item)}
                </Button>
              );
            })}
          </fieldset>
        </ScrollShadow>

        {/* The client's gyms, when they've named any: what they can do where. */}
        {clientGyms.length > 0 && (
          <ScrollShadow orientation="horizontal" className="-mx-4 px-4 py-1 md:mx-0 md:px-0">
            <fieldset className="flex w-max items-center gap-1.5 border-0 p-0 md:w-auto md:flex-wrap">
              <legend className="text-muted-foreground float-left mr-1 text-sm">
                {t("pickerGymLabel")}
              </legend>
              {[null, ...clientGyms].map((item) => {
                const selected = (item?.id ?? null) === gymFilter;
                return (
                  <Button
                    key={item?.id ?? ALL}
                    type="button"
                    variant={selected ? "default" : "outline"}
                    aria-pressed={selected}
                    className="h-11 max-w-48 shrink-0 rounded-full px-3.5 text-sm font-medium lg:h-9"
                    onClick={() => setGymFilter(item?.id ?? null)}
                  >
                    <span className="truncate">{item ? item.name : t("pickerGymAny")}</span>
                  </Button>
                );
              })}
            </fieldset>
          </ScrollShadow>
        )}

        {/* Row 3: Compact Muscle Group + Equipment Selects + Reset */}
        <div className="flex flex-wrap items-center gap-2">
          <Select
            items={muscleItems}
            value={group ?? ALL}
            onValueChange={(value) =>
              setGroup(
                value && (MUSCLE_GROUPS as readonly string[]).includes(value)
                  ? (value as MuscleGroup)
                  : null,
              )
            }
          >
            <SelectTrigger
              aria-label={t("pickerGroupsLabel")}
              className="bg-background h-11 min-w-[8.5rem] flex-1 rounded-xl px-3.5 text-sm sm:w-44 sm:flex-none lg:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {muscleItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            items={equipmentItems}
            value={equipment ?? ALL}
            onValueChange={(value) =>
              setEquipment(value && isEquipmentFilter(value) ? value : null)
            }
          >
            <SelectTrigger
              aria-label={t("pickerEquipmentLabel")}
              className="bg-background h-11 min-w-[8.5rem] flex-1 rounded-xl px-3.5 text-sm sm:w-48 sm:flex-none lg:h-9"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("pickerAllEquipment")}</SelectItem>
              {EQUIPMENT_GROUP_KEYS.map((g) => (
                <SelectItem key={g} value={g}>
                  {tEquipmentGroup(g)}
                </SelectItem>
              ))}
              <SelectSeparator />
              {EQUIPMENT.map((e) => (
                <SelectItem key={e} value={e}>
                  {tEquipment(e)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1 rounded-xl px-3 text-sm lg:h-9"
              onClick={clearFilters}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              {t("pickerClearFilters")}
            </Button>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,1fr)_19rem]">
        <ScrollShadow className="min-h-0 px-2 py-2 md:px-3">
          {browsing && createButton}
          {sections.map((section, index) => (
            <div key={section.heading} className="flex flex-col">
              <p
                id={`${listId}-${index}`}
                className="text-muted-foreground px-2 pt-2 pb-1.5 text-xs font-bold tracking-wider uppercase"
              >
                {section.heading}
              </p>
              <ul aria-labelledby={`${listId}-${index}`} className="flex flex-col gap-0.5">
                {section.items.map((option) => {
                  const on = picked.includes(option.id);
                  const order = picked.indexOf(option.id);
                  const checkboxId = `${listId}-${index}-${option.id}`;
                  return (
                    <li key={option.id}>
                      <label
                        htmlFor={checkboxId}
                        className={cn(
                          "hover:bg-surface-raised flex min-h-14 cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5",
                          on && "bg-primary/10 hover:bg-primary/15",
                          active?.id === option.id && "md:ring-border md:ring-1",
                        )}
                      >
                        <Checkbox
                          id={checkboxId}
                          checked={on}
                          disabled={!on && full}
                          onCheckedChange={(checked) => toggle(option.id, checked)}
                          onFocus={() => setActiveId(option.id)}
                          className="size-5"
                        />
                        <ExerciseThumb
                          primary={option.primaryMuscles}
                          secondary={option.secondaryMuscles}
                          className="h-9 w-12 shrink-0 rounded-lg"
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[0.9375rem] font-semibold">
                            {option.name}
                          </span>
                          <span className="text-muted-foreground truncate text-xs">
                            {meta(option)}
                          </span>
                        </span>
                        {gym && gymStatus(option.id) !== "unknown" && (
                          <span
                            className={cn(
                              "shrink-0 text-xs font-medium",
                              gymStatus(option.id) === "yes" ? "text-primary" : "text-warning",
                            )}
                          >
                            {gymStatus(option.id) === "yes" ? t("pickerGymYes") : t("pickerGymNo")}
                          </span>
                        )}
                        {option.isCustom && (
                          <span className="text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold">
                            {t("pickerYours")}
                          </span>
                        )}
                        {superset && order >= 0 && (
                          <span className="bg-primary text-primary-foreground shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums">
                            {t("supersetTag", { letter: nextLetter, position: order + 1 })}
                          </span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {results.length === 0 && (
            <p className="text-muted-foreground px-2 py-3 text-sm">{t("pickerNoMatches")}</p>
          )}
          {!browsing && createButton}
        </ScrollShadow>

        {/* Desktop preview of the exercise last focused or picked */}
        <aside
          aria-label={t("pickerPreview")}
          className="bg-card/60 hidden min-h-0 flex-col border-l md:flex"
        >
          <ScrollShadow className="flex min-h-0 flex-1 flex-col gap-3 p-4">
            {active && (
              <>
                <MuscleZoom
                  name={active.name}
                  primary={active.primaryMuscles}
                  secondary={active.secondaryMuscles}
                  className="h-32 w-full rounded-2xl"
                >
                  <ExerciseThumb
                    primary={active.primaryMuscles}
                    texture
                    secondary={active.secondaryMuscles}
                    className="size-full rounded-2xl"
                  />
                </MuscleZoom>
                <div className="flex flex-col gap-0.5">
                  <p className="text-base font-bold">{active.name}</p>
                  <p className="text-muted-foreground text-sm">{meta(active)}</p>
                  {active.secondaryMuscles.length > 0 && (
                    <p className="text-muted-foreground text-xs">
                      {t("pickerAlsoWorks", {
                        muscles: format.list(
                          active.secondaryMuscles.map((m) => (isMuscle(m) ? tMuscle(m) : m)),
                        ),
                      })}
                    </p>
                  )}
                </div>
                {/* Keyed, so a player opened for one exercise never loads another's video untapped. */}
                <ExerciseDemo
                  key={active.id}
                  name={active.name}
                  videoUrl={active.videoUrl}
                  animationClip={active.animationClip}
                />
                {/* Only where the preview shows, so phone taps don't ask for history nobody sees. */}
                {wide && <LastTimeNote clientId={clientId} exerciseId={active.id} unit={unit} />}
                {scheme && !superset && (
                  <p className="bg-primary/10 text-primary rounded-xl px-3 py-2 text-sm font-semibold tabular-nums">
                    {t("pickerWillAdd", { scheme })}
                  </p>
                )}
              </>
            )}
          </ScrollShadow>
        </aside>
      </div>

      <div className="flex flex-col gap-3 border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-5 md:pb-3">
        {superset && (
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:gap-5">
            <SupersetSchemeFields
              value={setup}
              onChange={(next) => setSetup((current) => ({ ...current, ...next }))}
              className="md:w-80 md:shrink-0"
            />
            <SupersetRestField
              value={setup.restSeconds}
              onChange={(restSeconds) => setSetup((current) => ({ ...current, restSeconds }))}
            />
          </div>
        )}
        <div className="flex items-center gap-3">
          <p className="text-muted-foreground min-w-0 flex-1 text-sm" aria-live="polite">
            {superset
              ? full && pickedOptions.length >= 2
                ? t("pickerSupersetFull", { count: limit })
                : pickedOptions.length < 2
                  ? pickedOptions.length === 0
                    ? t("pickerSupersetHint")
                    : t("pickerSupersetNeedsMore", { count: 2 - pickedOptions.length })
                  : t("schemeShared")
              : target
                ? t("pickerAddToSupersetHint", { letter: target.letter })
                : full && room > 0
                  ? t("pickerFull", { count: room })
                  : scheme
                    ? t("pickerSchemeEach", { scheme })
                    : t("pickerHint")}
          </p>
          <Button
            type="button"
            className="h-12 shrink-0 px-5 text-base lg:h-10 lg:text-sm"
            disabled={pickedOptions.length < (superset ? 2 : 1)}
            onClick={submit}
          >
            {superset
              ? t("pickerSupersetAdd", { count: pickedOptions.length })
              : target
                ? t("pickerAddToSuperset", { count: pickedOptions.length, letter: target.letter })
                : t("pickerAdd", { count: pickedOptions.length })}
          </Button>
        </div>
      </div>
    </>
  );
}
