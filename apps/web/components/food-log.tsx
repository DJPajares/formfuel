"use client";

import {
  type FavoriteMealRecord,
  type FoodEntryRecord,
  handsFromMacros,
  type FoodInput,
  macroFieldsFor,
  type MealPick,
  type NutritionLevel,
  type NutritionMacros,
  previousLocalDate,
  type QuickAdd,
  quickAddsFor,
  remainingMacros,
  sumMacros,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Plus, Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { FLOATING_ACTION } from "@/components/floating-action";
import { FavoritesSheet, MacroLine, SaveFavoriteSheet } from "@/components/favorite-meals";
import { FoodEntrySheet } from "@/components/food-entry-sheet";
import { LogMealSheet } from "@/components/log-meal-sheet";
import { Ring, type Tone } from "@/components/summary";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/offline/db";
import {
  addFoodEntry,
  copyEntries,
  deleteFavorite,
  deleteFoodEntry,
  entriesOn,
  favoritesOf,
  logFavorite,
  readCache,
  RECENT_FOOD_CACHE_KEY,
  type RecentFoodDto,
  refreshFood,
  refreshRecentFood,
  restoreFavorite,
  restoreFoodEntry,
  saveFavorite,
  updateFoodEntry,
} from "@/lib/offline/food";
import { formatEnergy, formatGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The day's live entries from the device's store (undefined while the first read runs). */
function useEntries(clientId: string, localDate: string): FoodEntryRecord[] | undefined {
  return useLiveQuery(() => entriesOn(clientId, localDate), [clientId, localDate]);
}

function useSyncState(clientId: string): SyncState {
  const online = useOnline();
  const pending = useLiveQuery(() => db.outbox.where({ clientId }).count(), [clientId]) ?? 0;
  if (!online) return "offline";
  return pending > 0 ? "pending" : "synced";
}

/** A round amount with its unit, "30 g", for the middle of a small ring. */
function RingAmount({ children }: { children: ReactNode }) {
  return <span className="text-xl leading-none font-bold tracking-tight">{children}</span>;
}

/** Three small rings in a row, each with what it counts written under it. */
function RingRow({
  rings,
}: {
  rings: { key: string; value: number; tone: Tone; amount: string; label: string; note?: string }[];
}) {
  return (
    <ul className="grid grid-cols-3 gap-2">
      {rings.map(({ key, value, tone, amount, label, note }) => (
        <li key={key} className="flex min-w-0 flex-col items-center gap-2 text-center">
          <Ring value={value} size={84} stroke={9} tone={tone}>
            <RingAmount>{amount}</RingAmount>
          </Ring>
          <span className="flex flex-col text-sm leading-snug tabular-nums">
            <span className="font-medium">{label}</span>
            {note && <span className="text-muted-foreground">{note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

const shareOf = (eaten: number, target: number) =>
  target > 0 ? eaten / target : eaten > 0 ? 1 : 0;
const toneOf = (eaten: number, target: number): Tone => (eaten > target ? "warning" : "success");

/**
 * What is left of today's target (PRD §12.1): calories as one big number over a bar, and a ring for
 * each macro. Without a target it shows what was eaten. Over the target the color turns amber and
 * the text says "over"; macros are shown as entered, never adjusted to match kcal.
 */
export function RemainingSummary({
  clientId,
  localDate,
  target,
  level = "full",
}: {
  clientId: string;
  localDate: string;
  target: NutritionMacros | null;
  /** The client's tracking level (PRD §12.3): hands, calories and protein, or every macro. */
  level?: NutritionLevel;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const entries = useEntries(clientId, localDate) ?? [];
  const eaten = sumMacros(entries);

  if (level === "portions") return <HandsSummary eaten={eaten} target={target} />;

  const left = target && remainingMacros(target, eaten);
  const whole = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  const macros = (
    [
      { key: "proteinG", label: t("protein") },
      { key: "carbsG", label: t("carbs") },
      { key: "fatG", label: t("fat") },
    ] as const
  ).filter(({ key }) => macroFieldsFor(level).includes(key));
  const ofTarget = (key: "proteinG" | "carbsG" | "fatG") =>
    t("eatenOfTarget", {
      eaten: whole(eaten[key]),
      target: whole(target?.[key] ?? 0),
    });
  const labelOf = (label: string, amount: number) =>
    t(amount < 0 ? "macroOver" : "macroLeft", { macro: label });

  return (
    <section
      aria-label={t(target ? "remainingSection" : "eatenToday")}
      className="summary-card flex flex-col gap-5 md:p-6"
    >
      <div className="flex flex-col gap-4">
        <p className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2 tabular-nums">
          <span className="text-6xl leading-[0.85] font-bold tracking-tighter min-[23.4rem]:text-7xl">
            {whole(Math.abs(left ? left.kcal : eaten.kcal))}
          </span>
          <span className="flex flex-col min-[23.4rem]:text-right">
            <span className="text-lg leading-snug font-semibold">
              {t(!left ? "kcalEatenToday" : left.kcal < 0 ? "kcalOverToday" : "kcalLeftToday")}
            </span>
            {target && (
              <span className="text-muted-foreground text-sm">
                {t("eatenOfTarget", {
                  eaten: whole(eaten.kcal),
                  target: formatEnergy(tUnits, target.kcal),
                })}
              </span>
            )}
          </span>
        </p>
        {target && (
          <div aria-hidden="true" className="bg-surface-raised h-3.5 overflow-hidden rounded-full">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-200",
                eaten.kcal > target.kcal ? "bg-warning" : "bg-success",
              )}
              style={{ width: `${Math.min(1, shareOf(eaten.kcal, target.kcal)) * 100}%` }}
            />
          </div>
        )}
      </div>
      {!target || !left ? (
        <div className="flex flex-col gap-1">
          <MacroLine macros={eaten} level={level} />
          <p className="text-muted-foreground text-sm">{t("noTargetForTotals")}</p>
        </div>
      ) : macros.length > 1 ? (
        <RingRow
          rings={macros.map(({ key, label }) => ({
            key,
            value: shareOf(eaten[key], target[key]),
            tone: toneOf(eaten[key], target[key]),
            amount: formatGrams(format, Math.abs(left[key])),
            label: labelOf(label, left[key]),
            note: ofTarget(key),
          }))}
        />
      ) : (
        macros.map(({ key, label }) => (
          <div key={key} className="flex items-center gap-4">
            <Ring
              value={shareOf(eaten[key], target[key])}
              size={84}
              stroke={9}
              tone={toneOf(eaten[key], target[key])}
            >
              <RingAmount>{formatGrams(format, Math.abs(left[key]))}</RingAmount>
            </Ring>
            <p className="flex flex-col tabular-nums">
              <span className="font-medium">{labelOf(label, left[key])}</span>
              <span className="text-muted-foreground text-sm">{ofTarget(key)}</span>
            </p>
          </div>
        ))
      )}
    </section>
  );
}

/**
 * At the portions level (PRD §12.3): the day as palms, cupped hands and thumbs, estimated from
 * the logged macros, against the target turned into hands the same way.
 */
function HandsSummary({
  eaten,
  target,
}: {
  eaten: NutritionMacros;
  target: NutritionMacros | null;
}) {
  const t = useTranslations("Nutrition");
  const format = useFormatter();
  const eatenHands = handsFromMacros(eaten);
  const targetHands = target ? handsFromMacros(target) : null;
  return (
    <section
      aria-labelledby="hands-summary-heading"
      className="summary-card flex flex-col gap-5 md:p-6"
    >
      <div className="flex flex-col gap-0.5">
        <h2 id="hands-summary-heading" className="text-lg font-semibold tracking-tight">
          {t("handsSection")}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t(targetHands ? "handsHint" : "handsHintNoTarget")}
        </p>
      </div>
      <RingRow
        rings={(["palm", "cupped", "thumb"] as const).map((portion) => {
          const value = eatenHands[portion];
          const goal = targetHands?.[portion] ?? 0;
          return {
            key: portion,
            value: targetHands ? shareOf(value, goal) : 0,
            tone: targetHands ? toneOf(value, goal) : "success",
            amount: format.number(value),
            label: t(`hand_${portion}`),
            ...(targetHands && { note: t("ofGoal", { target: format.number(goal) }) }),
          };
        })}
      />
    </section>
  );
}

/**
 * The client's usual meals for this time of day (from the last four weeks of named entries saved
 * on this device), then their coach's picks, leaving out what is already logged today.
 */
function useQuickAdds(
  clientId: string,
  localDate: string,
  todayEntries: FoodEntryRecord[] | undefined,
  picks: readonly MealPick[],
): QuickAdd[] {
  const t = useTranslations("Nutrition");
  const online = useOnline();
  useEffect(() => {
    if (online) void refreshRecentFood(clientId, localDate);
  }, [clientId, localDate, online]);
  // The hour is read with the cache, outside render; it updates whenever the cache does.
  const { recent, hour } = useLiveQuery(
    async () => ({
      recent: (await readCache<RecentFoodDto[]>(clientId, RECENT_FOOD_CACHE_KEY)) ?? [],
      hour: new Date().getHours(),
    }),
    [clientId, localDate],
  ) ?? { recent: [], hour: 12 };
  return quickAddsFor({
    recent,
    entries: todayEntries ?? [],
    picks,
    hour,
    today: localDate,
    // A meal by hand portions has a generic name, so it never says what was eaten.
    exclude: [t("handsMealName")],
  });
}

/** Long enough to read and undo a one-tap add. */
const NOTICE_MS = 8_000;

type Editing = { kind: "closed" } | { kind: "add" } | { kind: "edit"; entry: FoodEntryRecord };

/**
 * Today's food: quick-add, favorites, copy yesterday, and the entries (tap to edit or delete).
 * Every action writes to the device first, so it works offline and syncs later (PRD §20.1).
 */
export function FoodLog({
  clientId,
  localDate,
  level = "full",
  picks = [],
}: {
  clientId: string;
  localDate: string;
  level?: NutritionLevel;
  picks?: readonly MealPick[];
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const online = useOnline();
  const syncState = useSyncState(clientId);
  const yesterday = previousLocalDate(localDate);
  const entries = useEntries(clientId, localDate);
  const yesterdayEntries = useEntries(clientId, yesterday) ?? [];
  const favorites = useLiveQuery(() => favoritesOf(clientId), [clientId]) ?? [];

  const quickAdds = useQuickAdds(clientId, localDate, entries, picks);
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState<Editing>({ kind: "closed" });
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [saveSource, setSaveSource] = useState<{
    entries: NutritionMacros[];
    name: string;
  } | null>(null);
  // Hides copy yesterday at once, so a quick second tap can't copy the day twice.
  const [copiedFor, setCopiedFor] = useState<string | null>(null);
  // The day the server was last read for. Until then, today may have entries this device
  // hasn't seen, so copy yesterday waits (offline it is offered from what the device has).
  // Once the copies show, offer copy yesterday again if they are all deleted.
  if (copiedFor === localDate && entries !== undefined && entries.length > 0) setCopiedFor(null);
  const [refreshedFor, setRefreshedFor] = useState<string | null>(null);

  // Fill the device's store from the server whenever there is a connection.
  useEffect(() => {
    if (!online) return;
    let active = true;
    const refresh = () =>
      void refreshFood(clientId, [yesterday, localDate]).then((ok) => {
        if (ok && active) setRefreshedFor(localDate);
      });
    refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [clientId, localDate, yesterday, online]);

  const announce = (text: string, undo?: () => void) =>
    toast(text, {
      duration: NOTICE_MS,
      // Correcting a one-tap add is part of quick add: a full 48 px target on phone and tablet.
      classNames: { actionButton: "h-12! lg:h-9!" },
      ...(undo && { action: { label: t("undo"), onClick: undo } }),
    });

  function save(input: FoodInput) {
    const current = editing;
    setEditing({ kind: "closed" });
    if (current.kind === "edit") {
      void updateFoodEntry(clientId, current.entry, input);
      announce(t("announceSaved"));
    } else {
      void addFoodEntry(clientId, localDate, input);
      announce(t("announceAdded", { name: input.name ?? t("unnamedEntry") }));
    }
  }

  /** Logs an entry, with an undo: a one-tap add is easy to make by mistake. */
  function addWithUndo(input: FoodInput) {
    const added = addFoodEntry(clientId, localDate, input);
    announce(t("announceAdded", { name: input.name ?? t("unnamedEntry") }), () => {
      void added.then((entry) => deleteFoodEntry(clientId, entry));
      announce(t("announceUndone"));
    });
  }

  function logMeal(input: FoodInput) {
    setLogOpen(false);
    addWithUndo(input);
  }

  function addQuick(item: QuickAdd) {
    const { kcal, proteinG, carbsG, fatG, name } = item;
    addWithUndo({ name, kcal, proteinG, carbsG, fatG });
  }

  function remove(entry: FoodEntryRecord) {
    setEditing({ kind: "closed" });
    void deleteFoodEntry(clientId, entry);
    announce(t("announceDeleted", { name: entry.name ?? t("unnamedEntry") }), () => {
      void restoreFoodEntry(clientId, entry);
      announce(t("announceRestored"));
    });
  }

  function copyYesterday() {
    if (copiedFor === localDate) return;
    setCopiedFor(localDate);
    void copyEntries(clientId, yesterdayEntries, localDate);
    announce(t("announceCopied", { count: yesterdayEntries.length }));
  }

  function addFavorite(favorite: FavoriteMealRecord) {
    setFavoritesOpen(false);
    void logFavorite(clientId, favorite, localDate);
    announce(t("announceAdded", { name: favorite.name }));
  }

  function removeFavorite(favorite: FavoriteMealRecord) {
    void deleteFavorite(clientId, favorite);
    announce(t("announceFavoriteDeleted", { name: favorite.name }), () => {
      void restoreFavorite(clientId, favorite);
      announce(t("announceRestored"));
    });
  }

  function storeFavorite(name: string, source: NutritionMacros[]) {
    setSaveSource(null);
    void saveFavorite(clientId, name, source);
    announce(t("announceFavoriteSaved", { name: name.trim() }));
  }

  const yesterdayTotals = sumMacros(yesterdayEntries);
  const canCopyYesterday =
    copiedFor !== localDate &&
    (!online || refreshedFor === localDate) &&
    entries !== undefined &&
    entries.length === 0 &&
    yesterdayEntries.length > 0;

  const hasQuickAdds = quickAdds.length > 0;
  // Beside whichever heading comes first.
  const actions = (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        className="h-12 gap-1.5 rounded-full px-4 font-semibold lg:h-11"
        onClick={() => setFavoritesOpen(true)}
      >
        <Star className="size-4" aria-hidden="true" />
        {t("favorites")}
      </Button>
      <Button
        type="button"
        className="hidden h-11 gap-1.5 rounded-full px-4 font-semibold lg:inline-flex"
        onClick={() => setLogOpen(true)}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("logMeal")}
      </Button>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {hasQuickAdds && (
        <section aria-labelledby="quick-adds-heading" className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 pl-1">
            <h2 id="quick-adds-heading" className="text-lg font-semibold tracking-tight">
              {t("tapToAdd")}
            </h2>
            {actions}
          </div>
          <ul className="flex flex-col gap-2">
            {quickAdds.map((item) => (
              <li key={item.key}>
                <Button
                  type="button"
                  variant="ghost"
                  className="bg-surface hover:bg-surface-raised dark:hover:bg-surface-raised group h-auto min-h-15 w-full justify-between gap-3 rounded-[1.25rem] py-2 pr-2 pl-4.5 text-left font-normal"
                  aria-label={t("addQuick", { name: item.name })}
                  onClick={() => addQuick(item)}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-base font-medium">{item.name}</span>
                    <span className="text-muted-foreground truncate text-sm tabular-nums">
                      {level === "portions"
                        ? t(item.source === "usual" ? "usualMeta" : "pickMeta")
                        : t("quickMeta", {
                            source: t(item.source === "usual" ? "usualMeta" : "pickMeta"),
                            kcal: formatEnergy(tUnits, item.kcal),
                          })}
                    </span>
                  </span>
                  <span className="bg-surface-raised text-foreground group-hover:bg-surface grid size-11 shrink-0 place-items-center rounded-full">
                    <Plus className="size-5" aria-hidden="true" />
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="food-log-heading" className="flex flex-col gap-2">
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 pl-1">
          <h2 id="food-log-heading" className="text-lg font-semibold tracking-tight">
            {t("eatenToday")}
          </h2>
          {/* Saved is the normal state, and the page already says when the device is offline. */}
          {syncState === "pending" && <SyncStatus state={syncState} />}
          {!hasQuickAdds && actions}
        </div>
        {entries === undefined ? null : entries.length === 0 ? (
          <div className="summary-card flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-lg font-semibold">{t("noEntriesTitle")}</p>
            <p className="text-muted-foreground max-w-prose text-sm">{t("noEntriesBody")}</p>
            {canCopyYesterday && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-2 h-12 gap-2 rounded-full px-5 font-semibold lg:h-11"
                  onClick={copyYesterday}
                >
                  <Copy className="size-4" aria-hidden="true" />
                  {t("copyYesterday")}
                </Button>
                <p className="text-muted-foreground text-sm tabular-nums">
                  {t("copyYesterdayHint", {
                    count: yesterdayEntries.length,
                    kcal: formatEnergy(tUnits, yesterdayTotals.kcal),
                  })}
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <ul className="summary-card divide-border divide-y p-0">
              {entries.map((entry) => {
                const name = entry.name ?? t("unnamedEntry");
                const kcal = formatEnergy(tUnits, entry.kcal);
                return (
                  <li key={entry.id} className="group">
                    <Button
                      type="button"
                      variant="ghost"
                      className="hover:bg-surface-raised dark:hover:bg-surface-raised h-auto min-h-15 w-full justify-between gap-3 rounded-none px-4.5 py-2.5 text-left font-normal group-first:rounded-t-[1.625rem] group-last:rounded-b-[1.625rem]"
                      aria-label={t("editEntryLabel", { name, kcal })}
                      onClick={() => setEditing({ kind: "edit", entry })}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span
                          className={cn(
                            "truncate text-base font-medium",
                            entry.name === null && "text-muted-foreground",
                          )}
                        >
                          {name}
                        </span>
                        <MacroLine macros={entry} level={level} />
                      </span>
                      {level !== "portions" && (
                        <span className="shrink-0 text-base font-semibold tabular-nums">
                          {kcal}
                        </span>
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
            <Button
              type="button"
              variant="ghost"
              className="h-12 gap-2 self-start rounded-full px-3 lg:h-11"
              onClick={() => setSaveSource({ entries, name: "" })}
            >
              <Star className="size-4" aria-hidden="true" />
              {t("saveDayAsFavorite")}
            </Button>
          </>
        )}
      </section>

      {/* Within the thumb's reach on phone and tablet; on desktop it sits beside the heading. */}
      <Button
        type="button"
        data-page-sticky-bottom="below-lg"
        className={cn(
          FLOATING_ACTION,
          "fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(var(--shell-bottom)+1.75rem)] z-10 md:right-6 md:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] lg:hidden",
        )}
        onClick={() => setLogOpen(true)}
      >
        <Plus className="size-5.5" strokeWidth={2.5} aria-hidden="true" />
        {t("logMeal")}
      </Button>

      <LogMealSheet open={logOpen} level={level} onOpenChange={setLogOpen} onLog={logMeal} />
      <FoodEntrySheet
        open={editing.kind !== "closed"}
        macroFields={macroFieldsFor(level)}
        entry={editing.kind === "edit" ? editing.entry : null}
        onOpenChange={(open) => {
          if (!open) setEditing({ kind: "closed" });
        }}
        onSave={save}
        onDelete={remove}
        onSaveFavorite={(entry) => {
          setEditing({ kind: "closed" });
          setSaveSource({ entries: [entry], name: entry.name ?? "" });
        }}
      />
      <FavoritesSheet
        open={favoritesOpen}
        level={level}
        favorites={favorites}
        onOpenChange={setFavoritesOpen}
        onAdd={addFavorite}
        onDelete={removeFavorite}
      />
      <SaveFavoriteSheet
        source={saveSource}
        onOpenChange={(open) => {
          if (!open) setSaveSource(null);
        }}
        onSave={storeFavorite}
      />
    </div>
  );
}
