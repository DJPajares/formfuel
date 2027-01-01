"use client";

import {
  type CatalogFood,
  type CatalogFoodId,
  type FoodInput,
  FOOD_CATALOG,
  FOOD_CATEGORIES,
  HAND_PORTION_MAX,
  HAND_PORTIONS,
  type HandCounts,
  type HandPortion,
  macroFieldsFor,
  macrosFromHands,
  NO_HANDS,
  type NutritionLevel,
  SERVING_MULTIPLIERS,
  scaleMacros,
} from "@formfuel/shared";
import { Minus, Plus, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { EntryForm, FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatEnergy, formatGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tab = "foods" | "hands" | "numbers";
const TABS = ["foods", "hands", "numbers"] as const;

const SERVING_KEYS = { 0.5: "half", 1: "one", 1.5: "oneHalf", 2: "two" } as const;
type Multiplier = (typeof SERVING_MULTIPLIERS)[number];

const TOGGLE_ITEM =
  "border-border bg-surface-raised/40 text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground h-12 min-w-0 px-2 lg:h-10";

/**
 * "Log a meal" (PRD §12.3): a food from the built-in list with a serving size, a plate measured in
 * hand portions, or typed numbers. Each logs one entry with kcal and macros; the sheet closes as
 * soon as it is saved on the device.
 */
export function LogMealSheet({
  open,
  level,
  title,
  description,
  requireName = false,
  error,
  busy = false,
  onOpenChange,
  onLog,
}: {
  open: boolean;
  level: NutritionLevel;
  title?: string;
  description?: string;
  requireName?: boolean;
  error?: string | null;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onLog: (input: FoodInput) => void;
}) {
  const t = useTranslations("Nutrition");
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
        {/* Mounted per opening, so each starts fresh. */}
        {open && (
          <LogMeal
            level={level}
            title={title}
            description={description}
            requireName={requireName}
            error={error}
            busy={busy}
            onLog={onLog}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function LogMeal({
  level,
  title,
  description,
  requireName,
  error,
  busy,
  onLog,
}: {
  level: NutritionLevel;
  title?: string;
  description?: string;
  requireName?: boolean;
  error?: string | null;
  busy?: boolean;
  onLog: (input: FoodInput) => void;
}) {
  const t = useTranslations("Nutrition");
  const [tab, setTab] = useState<Tab>(level === "portions" ? "hands" : "foods");
  return (
    <div className="flex flex-col gap-4">
      <SheetHeader>
        <SheetTitle>{title ?? t("logMealTitle")}</SheetTitle>
        <SheetDescription>{description ?? t("logMealDescription")}</SheetDescription>
      </SheetHeader>
      <div className="px-4">
        <ToggleGroup
          aria-label={t("logMethod")}
          value={[tab]}
          onValueChange={(value) => {
            const next = value[0] as Tab | undefined;
            if (next) setTab(next);
          }}
          className="bg-surface-raised grid w-full grid-cols-3 gap-1 rounded-xl p-1"
        >
          {TABS.map((key) => (
            <ToggleGroupItem
              key={key}
              value={key}
              className="text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground h-12 min-w-0 rounded-lg px-1 text-sm font-medium aria-pressed:shadow-sm lg:h-9"
            >
              {t(key === "foods" ? "tabFoods" : key === "hands" ? "tabHands" : "tabNumbers")}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {tab === "foods" && <FoodsTab level={level} error={error} busy={busy} onLog={onLog} />}
      {tab === "hands" && <HandsTab level={level} error={error} busy={busy} onLog={onLog} />}
      {tab === "numbers" && (
        <EntryForm
          entry={null}
          macroFields={macroFieldsFor(level)}
          embedded
          requireName={requireName}
          error={error}
          busy={busy}
          onSave={onLog}
        />
      )}
    </div>
  );
}

export function FoodsTab({
  level,
  error,
  busy = false,
  onLog,
}: {
  level: NutritionLevel;
  error?: string | null;
  busy?: boolean;
  onLog: (input: FoodInput) => void;
}) {
  const t = useTranslations("Nutrition");
  const tFood = useTranslations("FoodCatalog");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const id = useId();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<CatalogFood | null>(null);
  const [multiplier, setMultiplier] = useState<Multiplier>(1);

  const name = (food: CatalogFood) => tFood(`items.${food.id as CatalogFoodId}.name`);
  const serving = (food: CatalogFood) => tFood(`items.${food.id as CatalogFoodId}.serving`);
  const needle = query.trim().toLocaleLowerCase();
  const matches = FOOD_CATALOG.filter(
    (food) => !needle || name(food).toLocaleLowerCase().includes(needle),
  );
  const showNumbers = level !== "portions" && level !== "check_in";

  function log() {
    if (!picked) return;
    const macros = scaleMacros(picked, multiplier);
    const base = name(picked);
    onLog({
      name:
        multiplier === 1
          ? base
          : t("servingsOf", {
              serving: base,
              count: t(`servingLabels.${SERVING_KEYS[multiplier]}`),
            }),
      ...macros,
    });
  }

  const pickedMacros = picked ? scaleMacros(picked, multiplier) : null;

  return (
    <>
      <div className="flex flex-col gap-3 px-4">
        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            id={`${id}-search`}
            type="search"
            aria-label={t("foodSearchLabel")}
            placeholder={t("foodSearchPlaceholder")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            className="h-12 pl-9 text-base lg:h-10"
          />
        </div>
        {matches.length === 0 ? (
          <p className="text-muted-foreground py-6 text-center text-sm">{t("foodNoMatch")}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {FOOD_CATEGORIES.map((category) => {
              const foods = matches.filter((food) => food.category === category);
              if (foods.length === 0) return null;
              return (
                <section key={category} aria-labelledby={`${id}-${category}`}>
                  <h3
                    id={`${id}-${category}`}
                    className="text-muted-foreground mb-1.5 text-sm font-semibold"
                  >
                    {tFood(`category_${category}`)}
                  </h3>
                  <ul className="bg-card divide-border flex flex-col divide-y rounded-xl border">
                    {foods.map((food) => {
                      const selected = picked?.id === food.id;
                      return (
                        <li key={food.id}>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-pressed={selected}
                            onClick={() => {
                              setPicked(selected ? null : food);
                              setMultiplier(1);
                            }}
                            className={cn(
                              "h-auto min-h-14 w-full justify-between gap-3 rounded-none px-4 py-2 text-left font-normal first:rounded-t-xl last:rounded-b-xl lg:min-h-11",
                              selected && "bg-primary/15 hover:bg-primary/20",
                            )}
                          >
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate font-medium">{name(food)}</span>
                              <span className="text-muted-foreground truncate text-sm">
                                {serving(food)}
                              </span>
                            </span>
                            {showNumbers && (
                              <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
                                {formatEnergy(tUnits, food.kcal)}
                              </span>
                            )}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>
      <SheetFooter className="bg-popover sticky bottom-0 gap-3 border-t pt-3">
        {picked && pickedMacros && (
          <div className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{name(picked)}</span>
              {showNumbers && (
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {t("kcalAndProtein", {
                    kcal: formatEnergy(tUnits, pickedMacros.kcal),
                    protein: formatGrams(format, pickedMacros.proteinG),
                  })}
                </span>
              )}
            </div>
            <ToggleGroup
              aria-label={t("servingsLabel")}
              value={[String(multiplier)]}
              onValueChange={(value) => {
                const next = Number(value[0]);
                if (next) setMultiplier(next as Multiplier);
              }}
              className="grid w-full grid-cols-4 gap-2"
            >
              {SERVING_MULTIPLIERS.map((value) => (
                <ToggleGroupItem
                  key={value}
                  value={String(value)}
                  variant="outline"
                  className={TOGGLE_ITEM}
                >
                  {t(`servingLabels.${SERVING_KEYS[value]}`)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm font-medium">
            {error}
          </p>
        )}
        <Button
          type="button"
          className="h-12 w-full text-base lg:h-10"
          focusableWhenDisabled
          disabled={!picked || busy}
          onClick={log}
        >
          {!picked || !pickedMacros
            ? t("pickFoodFirst")
            : showNumbers
              ? t("logFoodKcal", {
                  name: name(picked),
                  kcal: formatEnergy(tUnits, pickedMacros.kcal),
                })
              : t("logFood", { name: name(picked) })}
        </Button>
      </SheetFooter>
    </>
  );
}

export function HandsTab({
  level,
  error,
  busy = false,
  onLog,
}: {
  level: NutritionLevel;
  error?: string | null;
  busy?: boolean;
  onLog: (input: FoodInput) => void;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const [counts, setCounts] = useState<HandCounts>(NO_HANDS);
  const total = HAND_PORTIONS.reduce((sum, portion) => sum + counts[portion], 0);
  const macros = macrosFromHands(counts);
  const change = (portion: HandPortion, by: number) =>
    setCounts((prev) => ({
      ...prev,
      [portion]: Math.max(0, Math.min(HAND_PORTION_MAX, prev[portion] + by)),
    }));

  return (
    <>
      <div className="flex flex-col gap-3 px-4">
        <p className="text-muted-foreground text-sm">{t("handsIntro")}</p>
        <div className="grid grid-cols-2 gap-3">
          {HAND_PORTIONS.map((portion) => {
            const label = t(`handName_${portion}`);
            return (
              <div key={portion} className="bg-card flex flex-col gap-2 rounded-xl border p-3">
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">{label}</span>
                  <span className="text-muted-foreground text-sm">{t(`handHint_${portion}`)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="size-12 shrink-0"
                    aria-label={t("handLess", { portion: label })}
                    focusableWhenDisabled
                    disabled={counts[portion] === 0}
                    onClick={() => change(portion, -1)}
                  >
                    <Minus className="size-5" aria-hidden="true" />
                  </Button>
                  <output
                    aria-live="polite"
                    aria-label={label}
                    className="text-2xl font-semibold tabular-nums"
                  >
                    {counts[portion]}
                  </output>
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="text-primary size-12 shrink-0"
                    aria-label={t("handMore", { portion: label })}
                    focusableWhenDisabled
                    disabled={counts[portion] >= HAND_PORTION_MAX}
                    onClick={() => change(portion, 1)}
                  >
                    <Plus className="size-5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <SheetFooter className="bg-popover sticky bottom-0 gap-2 border-t pt-3">
        <p className="text-muted-foreground text-sm tabular-nums">
          {level === "portions" || level === "check_in"
            ? t("handsEstimatePortions")
            : t("handsEstimate", {
                kcal: formatEnergy(tUnits, macros.kcal),
                protein: formatGrams(format, macros.proteinG),
              })}
        </p>
        {error && (
          <p role="alert" className="text-destructive text-sm font-medium">
            {error}
          </p>
        )}
        <Button
          type="button"
          className="h-12 w-full text-base lg:h-10"
          focusableWhenDisabled
          disabled={total === 0 || busy}
          onClick={() => onLog({ name: t("handsMealName"), ...macros })}
        >
          {total === 0 ? t("addHandsFirst") : t("handsCount", { count: total })}
        </Button>
      </SheetFooter>
    </>
  );
}
