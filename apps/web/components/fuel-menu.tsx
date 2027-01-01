"use client";

import {
  activeSlotsForDay,
  currentSlotForHour,
  type DayType,
  DEFAULT_NUTRITION_LEVEL,
  type FavoriteMealRecord,
  type FoodInput,
  FUEL_MENU_LIMITS,
  type FuelMenuItemInput,
  type FuelMenuItemRecord,
  isGoodFitForRemaining,
  isSafeRecipeUrl,
  itemsForSlot,
  MEAL_DAY_TYPES,
  MEAL_SLOTS,
  type MealDayType,
  type MealSlot,
  nextShuffleMeal,
  type NutritionLevel,
  type NutritionMacros,
  parseFoodFields,
  pickBestFitMeal,
  remainingMacros,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Check,
  ExternalLink,
  Flame,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  Utensils,
} from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { MacroLine } from "@/components/favorite-meals";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { FoodsTab, HandsTab } from "@/components/log-meal-sheet";
import { useOnline } from "@/components/sync-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatEnergy } from "@/lib/format";
import { deleteFoodEntry, favoritesOf, readCache, saveCheckIn } from "@/lib/offline/food";
import {
  addFuelMenuItem,
  deleteFuelMenuItem,
  eatFuelMenuItem,
  fuelMenuOf,
  refreshFuelMenu,
  restoreFuelMenuItem,
} from "@/lib/offline/fuel-menu";
import { cn } from "@/lib/utils";

const TARGETS_CACHE_KEY = "nutrition-targets";

function subscribeHour(onChange: () => void) {
  const onVisible = () => {
    if (document.visibilityState === "visible") onChange();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => document.removeEventListener("visibilitychange", onVisible);
}

const getClientHour = () => new Date().getHours();
const getServerHour = () => 12;

/** Local hour (0–23), hydration-safe and refreshed when the app returns to the foreground. */
function useLocalHour(): number {
  return useSyncExternalStore(subscribeHour, getClientHour, getServerHour);
}

/** Live local Fuel Menu items synced from server when online. */
export function useFuelMenu(clientId: string | null) {
  const online = useOnline();
  const items = useLiveQuery(async () => (clientId ? fuelMenuOf(clientId) : []), [clientId]);
  useEffect(() => {
    if (!clientId || !online) return;
    void refreshFuelMenu(clientId);
  }, [clientId, online]);
  return items ?? [];
}

/**
 * Compact macro/portion subtitle adapting to all 4 nutrition tracking levels (PRD §12.3):
 * - `check_in`: hidden (no numbers)
 * - `portions`: hand portions only (never shows calories)
 * - `calories_protein`: kcal + labeled protein
 * - `full`: kcal + P · C · F
 */
function MealMetrics({ macros, level }: { macros: NutritionMacros; level: NutritionLevel }) {
  const tUnits = useTranslations("Units");
  if (level === "check_in") return null;
  if (level === "portions") return <MacroLine macros={macros} level="portions" />;
  return (
    <span className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
      <span>{formatEnergy(tUnits, macros.kcal)}</span>
      <MacroLine macros={macros} level={level} />
    </span>
  );
}

/**
 * Logs a 1-tap Fuel Menu meal: at `check_in` level it records today's check-in as `on_plan`
 * (avoiding an invisible 0-kcal FoodEntry that would mask check-ins in the coach view); at all
 * other levels it logs an immutable FoodEntry copy with an Undo toast.
 */
async function logFuelChoice(
  clientId: string,
  item: FuelMenuItemRecord,
  localDate: string,
  level: NutritionLevel,
  labels: { logged: string; undo: string },
  onUndo?: () => void,
) {
  if (level === "check_in") {
    await saveCheckIn(clientId, localDate, { result: "on_plan" });
    toast(labels.logged);
    return;
  }
  const entry = await eatFuelMenuItem(clientId, item, localDate);
  toast(labels.logged, {
    action: {
      label: labels.undo,
      onClick: () => {
        onUndo?.();
        void deleteFoodEntry(clientId, entry);
      },
    },
  });
}

/**
 * Compact 1-tap Eat / Shuffle widget embedded directly inside Today's Fuel card (PRD §12.4).
 * Surfaces the most relevant slot for right now, keeping controls >= 48px for one-thumb use.
 */
export function TodayFuelPick({
  clientId,
  localDate,
  dayType,
  workoutDone,
  level,
  remaining,
}: {
  clientId: string;
  localDate: string;
  dayType: DayType;
  workoutDone: boolean;
  level: NutritionLevel;
  remaining: NutritionMacros | null;
}) {
  const t = useTranslations("FuelMenu");
  const reducedMotion = useReducedMotion();
  const items = useFuelMenu(clientId);
  const hour = useLocalHour();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const preItems = itemsForSlot(items, "pre_workout", dayType);
  const postItems = itemsForSlot(items, "post_workout", dayType);
  const slot = currentSlotForHour({
    hour,
    dayType,
    workoutDone,
    hasPreWorkoutItems: preItems.length > 0,
    hasPostWorkoutItems: postItems.length > 0,
  });

  // Fall back to any populated active slot if the current hour's slot is empty.
  const activeSlots = activeSlotsForDay(dayType);
  const slotCandidates = itemsForSlot(items, slot, dayType);
  const fallbackSlot =
    slotCandidates.length > 0
      ? slot
      : (activeSlots.find(
          (candidateSlot) => itemsForSlot(items, candidateSlot, dayType).length > 0,
        ) ?? null);
  const candidates = fallbackSlot ? itemsForSlot(items, fallbackSlot, dayType) : [];

  if (!fallbackSlot || candidates.length === 0) {
    return (
      <div className="bg-surface-raised flex flex-col gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t("emptyMenuTitle")}</p>
          <p className="text-muted-foreground text-sm">{t("emptyMenuBody")}</p>
        </div>
        <Link
          href="/nutrition"
          className={buttonVariants({
            variant: "secondary",
            className: "h-12 shrink-0 rounded-full px-4 text-sm font-semibold",
          })}
        >
          {t("openFuelMenu")}
        </Link>
      </div>
    );
  }

  const activeItem =
    (selectedId ? candidates.find((c) => c.id === selectedId) : null) ??
    pickBestFitMeal(candidates, remaining) ??
    candidates[0]!;
  const goodFit = level !== "check_in" && isGoodFitForRemaining(activeItem, remaining);

  function handleEat() {
    void logFuelChoice(clientId, activeItem, localDate, level, {
      logged: t("loggedToast", { name: activeItem.name }),
      undo: t("undo"),
    });
  }

  function handleShuffle() {
    const next = nextShuffleMeal(candidates, activeItem.id, remaining);
    if (next) setSelectedId(next.id);
  }

  return (
    <div className="bg-surface-raised flex flex-col gap-2.5 rounded-2xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-muted-foreground text-sm font-semibold">
          {t("nextSlotLabel", { slot: t(`slot_${fallbackSlot}`) })}
        </span>
        {goodFit && (
          <span className="bg-success/15 text-success inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
            <Sparkles className="size-3.5" aria-hidden="true" />
            {t("bestFit")}
          </span>
        )}
      </div>

      <div aria-live="polite">
        <m.div
          key={activeItem.id}
          initial={reducedMotion !== false ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="flex flex-col gap-0.5"
        >
          <p className="text-base leading-snug font-semibold">{activeItem.name}</p>
          <MealMetrics macros={activeItem} level={level} />
          {activeItem.prepNote && (
            <p className="text-muted-foreground text-sm">{activeItem.prepNote}</p>
          )}
        </m.div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          type="button"
          className="h-12 flex-1 gap-1.5 rounded-full text-sm font-semibold"
          aria-label={t("eatMealLabel", { name: activeItem.name })}
          onClick={handleEat}
        >
          <Check className="size-4" aria-hidden="true" />
          {t("eat")}
        </Button>
        {candidates.length > 1 && (
          <Button
            type="button"
            variant="secondary"
            className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
            aria-label={t("shuffleSlotLabel", { slot: t(`slot_${fallbackSlot}`) })}
            onClick={handleShuffle}
          >
            <Shuffle className="size-4" aria-hidden="true" />
            {t("shuffle")}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Glanceable 1-line Pre-Workout fuel cue inside Today's workout hero card (PRD §12.4).
 * Never blocks starting the workout; offers 1-tap Eat and Shuffle when pre-workout items exist.
 */
export function PreWorkoutFuelCue({
  clientId,
  localDate,
  level,
}: {
  clientId: string;
  localDate: string;
  level: NutritionLevel;
}) {
  const t = useTranslations("FuelMenu");
  const items = useFuelMenu(clientId);
  const preItems = itemsForSlot(items, "pre_workout", "training");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (preItems.length === 0) return null;
  const activeItem =
    (selectedId ? preItems.find((item) => item.id === selectedId) : null) ?? preItems[0]!;

  function handleEat() {
    void logFuelChoice(clientId, activeItem, localDate, level, {
      logged: t("loggedToast", { name: activeItem.name }),
      undo: t("undo"),
    });
  }

  return (
    <div className="bg-surface-raised flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5" aria-live="polite">
        <Flame className="text-success size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-muted-foreground text-sm font-medium">{t("preWorkoutCue")}</p>
          <p className="truncate text-base font-semibold">{activeItem.name}</p>
          <MealMetrics macros={activeItem} level={level} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        {preItems.length > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-12 rounded-full"
            aria-label={t("shuffleSlotLabel", { slot: t("slot_pre_workout") })}
            onClick={() => {
              const next = nextShuffleMeal(preItems, activeItem.id, null);
              if (next) setSelectedId(next.id);
            }}
          >
            <Shuffle className="size-4" aria-hidden="true" />
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
          aria-label={t("eatMealLabel", { name: activeItem.name })}
          onClick={() => void handleEat()}
        >
          <Check className="size-4" aria-hidden="true" />
          {t("eat")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Post-Workout "Refuel Your Lifts" card shown on WorkoutSummary (PRD §12.4).
 * Works 100% offline from Dexie's local Fuel Menu and respects the client's cached NutritionLevel.
 */
export function PostWorkoutRefuelCard({
  clientId,
  localDate,
}: {
  clientId: string;
  localDate: string;
}) {
  const t = useTranslations("FuelMenu");
  const items = useFuelMenu(clientId);
  const hour = useLocalHour();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loggedName, setLoggedName] = useState<string | null>(null);

  // Respect the client's cached tracking level so `check_in` / `portions` never show calories.
  const cachedLevel = useLiveQuery(async () => {
    const cached = await readCache<{ level?: NutritionLevel }>(clientId, TARGETS_CACHE_KEY);
    return cached?.level ?? DEFAULT_NUTRITION_LEVEL;
  }, [clientId]);
  const level = cachedLevel ?? DEFAULT_NUTRITION_LEVEL;

  const postItems = itemsForSlot(items, "post_workout", "training");
  const fallbackSlot = currentSlotForHour({
    hour,
    dayType: "training",
    workoutDone: true,
    hasPreWorkoutItems: false,
    hasPostWorkoutItems: false,
  });
  const activeSlot: MealSlot = postItems.length > 0 ? "post_workout" : fallbackSlot;
  const candidates =
    postItems.length > 0 ? postItems : itemsForSlot(items, fallbackSlot, "training");
  const activeItem =
    (selectedId ? candidates.find((item) => item.id === selectedId) : null) ??
    candidates[0] ??
    null;

  function handleLogRefuel() {
    if (!activeItem) return;
    setLoggedName(activeItem.name);
    void logFuelChoice(
      clientId,
      activeItem,
      localDate,
      level,
      { logged: t("loggedToast", { name: activeItem.name }), undo: t("undo") },
      () => setLoggedName(null),
    );
  }

  return (
    <section aria-labelledby="refuel-heading" className="summary-card flex flex-col gap-3 md:p-6">
      <div className="flex flex-col gap-1">
        <h2 id="refuel-heading" className="flex items-center gap-2 text-lg font-semibold">
          <Utensils className="text-success size-5" aria-hidden="true" />
          {t("postWorkoutHeading")}
        </h2>
        <p className="text-muted-foreground text-sm">{t("postWorkoutBody")}</p>
      </div>

      {loggedName ? (
        <div className="bg-success/15 text-success flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold">
          <Check className="size-4 shrink-0" aria-hidden="true" />
          {t("postWorkoutLogged", { name: loggedName })}
        </div>
      ) : activeItem ? (
        <div className="bg-surface-raised flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0" aria-live="polite">
            <p className="text-base font-semibold">{activeItem.name}</p>
            <MealMetrics macros={activeItem} level={level} />
            {activeItem.prepNote && (
              <p className="text-muted-foreground mt-0.5 text-sm">{activeItem.prepNote}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {candidates.length > 1 && (
              <Button
                type="button"
                variant="outline"
                className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
                aria-label={t("shuffleSlotLabel", { slot: t(`slot_${activeSlot}`) })}
                onClick={() => {
                  const next = nextShuffleMeal(candidates, activeItem.id, null);
                  if (next) setSelectedId(next.id);
                }}
              >
                <Shuffle className="size-4" aria-hidden="true" />
                {t("shuffle")}
              </Button>
            )}
            <Button
              type="button"
              className="h-12 flex-1 gap-1.5 rounded-full px-5 text-sm font-semibold sm:flex-none"
              onClick={handleLogRefuel}
            >
              <Check className="size-4" aria-hidden="true" />
              {t("logRefuel")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-surface-raised flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground text-sm">{t("postWorkoutEmpty")}</p>
          <Link
            href="/nutrition"
            className={buttonVariants({
              variant: "secondary",
              className: "h-12 shrink-0 rounded-full px-5 text-sm font-semibold",
            })}
          >
            {t("openFuelMenu")}
          </Link>
        </div>
      )}
    </section>
  );
}

/**
 * Full modular Fuel Menu section for the client `/nutrition` screen (PRD §12.4).
 * Displays active slots for `dayType`, 1-tap Eat & Shuffle per slot, Best fit badges, and an
 * offline-first Add Meal sheet (Custom, built-in catalog, or saved Favorites).
 */
export function FuelMenuSection({
  clientId,
  localDate,
  dayType,
  level,
  target,
  totals,
}: {
  clientId: string;
  localDate: string;
  dayType: DayType;
  level: NutritionLevel;
  target: NutritionMacros | null;
  totals: NutritionMacros;
}) {
  const t = useTranslations("FuelMenu");
  const reducedMotion = useReducedMotion();
  const items = useFuelMenu(clientId);
  const [selectedBySlot, setSelectedBySlot] = useState<Partial<Record<MealSlot, string>>>({});
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetSlot, setSheetSlot] = useState<MealSlot>("lunch");

  const remaining = target ? remainingMacros(target, totals) : null;
  const slots = activeSlotsForDay(dayType);

  function openAddFor(slot: MealSlot) {
    setSheetSlot(slot);
    setSheetOpen(true);
  }

  function handleEat(item: FuelMenuItemRecord) {
    void logFuelChoice(clientId, item, localDate, level, {
      logged: t("loggedToast", { name: item.name }),
      undo: t("undo"),
    });
  }

  async function handleRemove(item: FuelMenuItemRecord) {
    await deleteFuelMenuItem(clientId, item);
    toast(t("removedToast", { name: item.name }), {
      action: {
        label: t("undo"),
        onClick: () => void restoreFuelMenuItem(clientId, item),
      },
    });
  }

  return (
    <section aria-labelledby="fuel-menu-heading" className="summary-card flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 id="fuel-menu-heading" className="text-lg font-semibold tracking-tight">
            {t("heading")}
          </h2>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold lg:h-11"
          onClick={() => openAddFor("lunch")}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addMeal")}
        </Button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Utensils}
          title={t("emptyMenuTitle")}
          description={t("emptyMenuBody")}
          action={
            <Button
              type="button"
              className="h-12 rounded-full px-6 text-sm font-semibold"
              onClick={() => openAddFor("breakfast")}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("addMeal")}
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3">
          {slots.map((slot) => {
            const candidates = itemsForSlot(items, slot, dayType);
            const chosenId = selectedBySlot[slot];
            const activeItem =
              (chosenId ? candidates.find((c) => c.id === chosenId) : null) ??
              pickBestFitMeal(candidates, remaining) ??
              null;
            const goodFit =
              activeItem !== null &&
              level !== "check_in" &&
              isGoodFitForRemaining(activeItem, remaining);

            return (
              <li key={slot} className="bg-surface-raised flex flex-col gap-2.5 rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-foreground text-sm font-semibold">
                      {t(`slot_${slot}`)}
                    </span>
                    {candidates.length > 0 && (
                      <span className="text-muted-foreground text-sm">
                        {t("optionCount", { count: candidates.length })}
                      </span>
                    )}
                    {goodFit && (
                      <span className="bg-success/15 text-success inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
                        <Sparkles className="size-3.5" aria-hidden="true" />
                        {t("bestFit")}
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 gap-1 rounded-full px-3 text-sm font-semibold"
                    aria-label={t("addToSlot", { slot: t(`slot_${slot}`) })}
                    onClick={() => openAddFor(slot)}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {t("addShort")}
                  </Button>
                </div>

                {!activeItem ? (
                  <p className="text-muted-foreground text-sm">{t("emptySlot")}</p>
                ) : (
                  <>
                    <div aria-live="polite">
                      <m.div
                        key={activeItem.id}
                        initial={reducedMotion !== false ? false : { opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.16 }}
                        className="flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-base font-semibold">{activeItem.name}</span>
                            {activeItem.addedBy === "coach" && (
                              <span className="bg-primary/15 text-primary rounded-full px-2.5 py-0.5 text-sm font-semibold">
                                {t("coachPickBadge")}
                              </span>
                            )}
                          </div>
                          <MealMetrics macros={activeItem} level={level} />
                          {activeItem.prepNote && (
                            <p className="text-muted-foreground mt-0.5 text-sm">
                              {activeItem.prepNote}
                            </p>
                          )}
                          {activeItem.recipeUrl && isSafeRecipeUrl(activeItem.recipeUrl) && (
                            <a
                              href={activeItem.recipeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary inline-flex min-h-11 items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline"
                            >
                              {t("recipeLink")}
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive size-11 shrink-0 rounded-full"
                          aria-label={t("removeMealLabel", { name: activeItem.name })}
                          onClick={() => void handleRemove(activeItem)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </m.div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        className="h-12 flex-1 gap-1.5 rounded-full text-sm font-semibold"
                        aria-label={t("eatMealLabel", { name: activeItem.name })}
                        onClick={() => void handleEat(activeItem)}
                      >
                        <Check className="size-4" aria-hidden="true" />
                        {t("eat")}
                      </Button>
                      {candidates.length > 1 && (
                        <Button
                          type="button"
                          variant="secondary"
                          className="h-12 gap-1.5 rounded-full px-4 text-sm font-semibold"
                          aria-label={t("shuffleSlotLabel", { slot: t(`slot_${slot}`) })}
                          onClick={() => {
                            const next = nextShuffleMeal(candidates, activeItem.id, remaining);
                            if (next) {
                              setSelectedBySlot((prev) => ({ ...prev, [slot]: next.id }));
                            }
                          }}
                        >
                          <Shuffle className="size-4" aria-hidden="true" />
                          {t("shuffle")}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <FuelMenuPickerSheet
        open={sheetOpen}
        defaultSlot={sheetSlot}
        level={level}
        favoritesClientId={clientId}
        onOpenChange={setSheetOpen}
        onPick={async (input) => {
          await addFuelMenuItem(clientId, input, items.length);
        }}
      />
    </section>
  );
}

type PickerTab = "foods" | "hands" | "favorites" | "numbers";

const PICKER_CHIP_CLASS =
  "border-border bg-surface-raised/40 text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground h-12 rounded-full px-3.5 text-sm font-semibold lg:h-10";

/**
 * Reusable meal-picker sheet for Fuel Menu (both client `/nutrition` and Coach Client Detail):
 * defaults to FormFuel's searchable Foods catalog (with ½, 1, 1½, 2 servings) or Hand portions
 * plate builder, with Favorites and typed Numbers as secondary tabs.
 */
export function FuelMenuPickerSheet({
  open,
  defaultSlot = "lunch",
  level,
  favoritesClientId,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  defaultSlot?: MealSlot;
  level: NutritionLevel;
  /** When set, shows the client's saved Favorites tab. */
  favoritesClientId?: string;
  onOpenChange: (open: boolean) => void;
  /** Return an error message to keep the sheet open and display it; otherwise the sheet closes. */
  onPick: (input: FuelMenuItemInput) => Promise<string | void> | string | void;
}) {
  const t = useTranslations("FuelMenu");
  const [busy, setBusy] = useState(false);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <SheetContent side="bottom" scrollable closeLabel={t("close")} className={FOOD_SHEET_CLASS}>
        {/* Mounted per opening so each session starts fresh while preserving Sheet exit transitions. */}
        {open && (
          <FuelMenuPickerBody
            defaultSlot={defaultSlot}
            level={level}
            favoritesClientId={favoritesClientId}
            busy={busy}
            setBusy={setBusy}
            onClose={() => onOpenChange(false)}
            onPick={onPick}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function FuelMenuPickerBody({
  defaultSlot,
  level,
  favoritesClientId,
  busy,
  setBusy,
  onClose,
  onPick,
}: {
  defaultSlot: MealSlot;
  level: NutritionLevel;
  favoritesClientId?: string;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onPick: (input: FuelMenuItemInput) => Promise<string | void> | string | void;
}) {
  const t = useTranslations("FuelMenu");
  const tNutrition = useTranslations("Nutrition");
  const formId = useId();
  const slotLabelId = `${formId}-slot-label`;
  const dayTypeLabelId = `${formId}-daytype-label`;

  const [tab, setTab] = useState<PickerTab>(level === "portions" ? "hands" : "foods");
  const [slot, setSlot] = useState<MealSlot>(defaultSlot);
  const [dayType, setDayType] = useState<MealDayType>(
    defaultSlot === "pre_workout" || defaultSlot === "post_workout" ? "training" : "any",
  );
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [proteinG, setProteinG] = useState("");
  const [carbsG, setCarbsG] = useState("");
  const [fatG, setFatG] = useState("");
  const [prepNote, setPrepNote] = useState("");
  const [recipeUrl, setRecipeUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const favorites = useLiveQuery(
    async () => (favoritesClientId ? favoritesOf(favoritesClientId) : []),
    [favoritesClientId],
  );

  const tabs: readonly PickerTab[] = favoritesClientId
    ? ["foods", "hands", "favorites", "numbers"]
    : ["foods", "hands", "numbers"];
  const pickerLevel: NutritionLevel = level === "check_in" ? "portions" : level;

  async function savePicked(input: FoodInput) {
    if (busy) return;
    const trimmedName = input.name?.trim();
    if (!trimmedName) {
      setError(t("nameRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const err = await onPick({
        slot,
        dayType,
        name: trimmedName,
        kcal: input.kcal,
        proteinG: input.proteinG,
        carbsG: input.carbsG,
        fatG: input.fatG,
      });
      if (err) setError(err);
      else onClose();
    } catch {
      setError(t("coachMenuAddFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleCustomSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName || trimmedName.length > FUEL_MENU_LIMITS.nameMaxLength) {
      setError(t("nameRequired"));
      return;
    }
    const parsed = parseFoodFields({
      name: trimmedName,
      kcal: level === "check_in" ? kcal.trim() || "0" : kcal,
      proteinG,
      carbsG,
      fatG,
    });
    if ("bad" in parsed) {
      setError(t("invalidNumbers"));
      return;
    }
    const trimmedUrl = recipeUrl.trim();
    if (trimmedUrl && !isSafeRecipeUrl(trimmedUrl)) {
      setError(t("recipeUrlInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const err = await onPick({
        slot,
        dayType,
        name: trimmedName,
        kcal: parsed.input.kcal,
        proteinG: parsed.input.proteinG,
        carbsG: parsed.input.carbsG,
        fatG: parsed.input.fatG,
        prepNote: prepNote.trim() || null,
        recipeUrl: trimmedUrl || null,
      });
      if (err) setError(err);
      else onClose();
    } catch {
      setError(t("coachMenuAddFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <SheetHeader>
        <SheetTitle>{t("sheetTitle")}</SheetTitle>
        <SheetDescription>{t("sheetDescription")}</SheetDescription>
      </SheetHeader>

      {/* Slot & Day Type selectors */}
      <div className="flex flex-col gap-3 px-4">
        <div className="flex flex-col gap-1.5">
          <Label id={slotLabelId}>{t("slotLabel")}</Label>
          <ToggleGroup
            aria-labelledby={slotLabelId}
            value={[slot]}
            onValueChange={(value) => {
              const next = value[0] as MealSlot | undefined;
              if (next) setSlot(next);
            }}
            className="flex flex-wrap gap-2"
          >
            {MEAL_SLOTS.map((s) => (
              <ToggleGroupItem key={s} value={s} variant="outline" className={PICKER_CHIP_CLASS}>
                {t(`slot_${s}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label id={dayTypeLabelId}>{t("dayTypeLabel")}</Label>
          <ToggleGroup
            aria-labelledby={dayTypeLabelId}
            value={[dayType]}
            onValueChange={(value) => {
              const next = value[0] as MealDayType | undefined;
              if (next) setDayType(next);
            }}
            className="grid grid-cols-3 gap-2"
          >
            {MEAL_DAY_TYPES.map((dt) => (
              <ToggleGroupItem key={dt} value={dt} variant="outline" className={PICKER_CHIP_CLASS}>
                {t(`dayType_${dt}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* Same low-effort picker tabs as Log a meal: Foods · Hand portions · Favorites · Numbers */}
        <ToggleGroup
          aria-label={t("modeLabel")}
          value={[tab]}
          onValueChange={(value) => {
            const next = value[0] as PickerTab | undefined;
            if (next) {
              setTab(next);
              setError(null);
            }
          }}
          className={cn(
            "bg-surface-raised grid w-full gap-1 rounded-xl p-1",
            tabs.length === 4 ? "grid-cols-4" : "grid-cols-3",
          )}
        >
          {tabs.map((key) => (
            <ToggleGroupItem
              key={key}
              value={key}
              className="text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground h-auto min-h-12 min-w-0 rounded-lg px-1.5 py-1.5 text-center text-sm leading-tight font-medium whitespace-normal aria-pressed:shadow-sm lg:min-h-10"
            >
              {key === "foods"
                ? tNutrition("tabFoods")
                : key === "hands"
                  ? tNutrition("tabHands")
                  : key === "favorites"
                    ? t("modeFavorites")
                    : tNutrition("tabNumbers")}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {error && tab === "favorites" && (
          <p role="alert" className="text-destructive text-sm font-medium">
            {error}
          </p>
        )}
      </div>

      {tab === "foods" && (
        <FoodsTab
          level={pickerLevel}
          error={error}
          busy={busy}
          onLog={(input) => void savePicked(input)}
        />
      )}

      {tab === "hands" && (
        <HandsTab
          level={pickerLevel}
          error={error}
          busy={busy}
          onLog={(input) => void savePicked(input)}
        />
      )}

      {tab === "favorites" && (
        <ul className="grid gap-2 px-4 pb-4">
          {(favorites ?? []).length === 0 ? (
            <li className="text-muted-foreground py-6 text-center text-sm">{t("emptySlot")}</li>
          ) : (
            (favorites ?? []).map((fav: FavoriteMealRecord) => (
              <li key={fav.id}>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void savePicked({
                      name: fav.name,
                      kcal: fav.kcal,
                      proteinG: fav.proteinG,
                      carbsG: fav.carbsG,
                      fatG: fav.fatG,
                    })
                  }
                  className="bg-surface-raised hover:border-primary/60 hover:bg-surface-raised flex h-auto min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-transparent px-4 py-2.5 text-left font-normal"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-base font-semibold">{fav.name}</span>
                    <MealMetrics macros={fav} level={level} />
                  </span>
                  <Plus className="text-primary size-4 shrink-0" aria-hidden="true" />
                </Button>
              </li>
            ))
          )}
        </ul>
      )}

      {tab === "numbers" && (
        <form
          noValidate
          onSubmit={(e) => void handleCustomSubmit(e)}
          className="flex flex-col gap-3 px-4 pb-4"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-name`}>{t("nameLabel")}</Label>
            <Input
              id={`${formId}-name`}
              className="h-12 text-base lg:h-10"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={FUEL_MENU_LIMITS.nameMaxLength}
              placeholder={t("namePlaceholder")}
              required
            />
          </div>

          {level !== "check_in" && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${formId}-kcal`}>{t("kcalLabel")}</Label>
                <Input
                  id={`${formId}-kcal`}
                  className="h-12 text-base lg:h-10"
                  inputMode="numeric"
                  value={kcal}
                  onChange={(e) => setKcal(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${formId}-protein`}>{t("proteinLabel")}</Label>
                <Input
                  id={`${formId}-protein`}
                  className="h-12 text-base lg:h-10"
                  inputMode="decimal"
                  value={proteinG}
                  onChange={(e) => setProteinG(e.target.value)}
                />
              </div>
              {level === "full" && (
                <>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${formId}-carbs`}>{t("carbsLabel")}</Label>
                    <Input
                      id={`${formId}-carbs`}
                      className="h-12 text-base lg:h-10"
                      inputMode="decimal"
                      value={carbsG}
                      onChange={(e) => setCarbsG(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`${formId}-fat`}>{t("fatLabel")}</Label>
                    <Input
                      id={`${formId}-fat`}
                      className="h-12 text-base lg:h-10"
                      inputMode="decimal"
                      value={fatG}
                      onChange={(e) => setFatG(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-note`}>{t("prepNoteLabel")}</Label>
            <Input
              id={`${formId}-note`}
              className="h-12 text-base lg:h-10"
              value={prepNote}
              onChange={(e) => setPrepNote(e.target.value)}
              maxLength={FUEL_MENU_LIMITS.prepNoteMaxLength}
              placeholder={t("prepNotePlaceholder")}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${formId}-url`}>{t("recipeUrlLabel")}</Label>
            <Input
              id={`${formId}-url`}
              type="url"
              className="h-12 text-base lg:h-10"
              value={recipeUrl}
              onChange={(e) => setRecipeUrl(e.target.value)}
              maxLength={FUEL_MENU_LIMITS.recipeUrlMaxLength}
              placeholder={t("recipeUrlPlaceholder")}
            />
          </div>

          {error && (
            <p role="alert" className="text-destructive text-sm font-medium">
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={busy}
            className="mt-1 h-12 rounded-full text-base font-semibold"
          >
            {t("saveMeal")}
          </Button>
        </form>
      )}
    </div>
  );
}
