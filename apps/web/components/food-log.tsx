"use client";

import {
  type FavoriteMealRecord,
  type FoodEntryRecord,
  type NutritionMacros,
  previousLocalDate,
  remainingMacros,
  sumMacros,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Plus, Star } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { FavoritesSheet, MacroLine, SaveFavoriteSheet } from "@/components/favorite-meals";
import { FoodEntrySheet } from "@/components/food-entry-sheet";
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
  type FoodInput,
  logFavorite,
  refreshFood,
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

function Bar({ eaten, target, large }: { eaten: number; target: number; large?: boolean }) {
  const over = eaten > target;
  const percent = target > 0 ? Math.min(100, (eaten / target) * 100) : eaten > 0 ? 100 : 0;
  return (
    // Decorative: the same numbers are written out next to every bar.
    <div
      aria-hidden="true"
      className={cn("bg-surface-raised w-full overflow-hidden rounded-full", large ? "h-3" : "h-2")}
    >
      <div
        className={cn(
          "h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300",
          over ? "bg-warning" : "bg-primary",
        )}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

/**
 * Remaining kcal and macros against today's target as simple bars (PRD §12.1). Without a target
 * it shows what was eaten. Over the target the bar turns amber and the text says "over"; macros
 * are shown as entered, never adjusted to match kcal.
 */
export function RemainingSummary({
  clientId,
  localDate,
  target,
  heading,
}: {
  clientId: string;
  localDate: string;
  target: NutritionMacros | null;
  heading: string;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const entries = useEntries(clientId, localDate) ?? [];
  const eaten = sumMacros(entries);

  if (!target) {
    return (
      <section
        aria-label={t("eatenToday")}
        className="bg-card flex flex-col gap-2 rounded-xl border p-5"
      >
        <h2 className="text-muted-foreground text-sm font-medium">{heading}</h2>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatEnergy(tUnits, eaten.kcal)}
        </p>
        <MacroLine macros={eaten} />
        <p className="text-muted-foreground text-sm">{t("noTargetForTotals")}</p>
      </section>
    );
  }

  const left = remainingMacros(target, eaten);
  const kcalText =
    left.kcal >= 0
      ? t("amountLeft", { value: formatEnergy(tUnits, left.kcal) })
      : t("amountOver", { value: formatEnergy(tUnits, -left.kcal) });
  const macros = [
    { key: "proteinG", label: t("protein") },
    { key: "carbsG", label: t("carbs") },
    { key: "fatG", label: t("fat") },
  ] as const;

  return (
    <section
      aria-label={t("remainingSection")}
      className="bg-card @container flex flex-col gap-5 rounded-xl border p-5"
    >
      <div className="flex flex-col gap-2">
        <h2 className="text-muted-foreground text-sm font-medium">{heading}</h2>
        <p className="text-3xl font-semibold tracking-tight tabular-nums md:text-4xl">{kcalText}</p>
        <Bar large eaten={eaten.kcal} target={target.kcal} />
        <p className="text-muted-foreground text-sm tabular-nums">
          {t("eatenOfTarget", {
            eaten: formatEnergy(tUnits, eaten.kcal),
            target: formatEnergy(tUnits, target.kcal),
          })}
        </p>
      </div>
      <div className="grid gap-4 @lg:grid-cols-3">
        {macros.map(({ key, label }) => {
          const valueText = t("eatenOfTarget", {
            eaten: formatGrams(format, eaten[key]),
            target: formatGrams(format, target[key]),
          });
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-muted-foreground text-sm tabular-nums">
                  {left[key] >= 0
                    ? t("amountLeft", { value: formatGrams(format, left[key]) })
                    : t("amountOver", { value: formatGrams(format, -left[key]) })}
                </span>
              </div>
              <Bar eaten={eaten[key]} target={target[key]} />
              <span className="text-muted-foreground text-xs tabular-nums">{valueText}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

interface Notice {
  text: string;
  undo?: (() => void) | undefined;
  seq: number;
}

const NOTICE_MS = 8_000;

type Editing = { kind: "closed" } | { kind: "add" } | { kind: "edit"; entry: FoodEntryRecord };

/**
 * Today's food: quick-add, favorites, copy yesterday, and the entries (tap to edit or delete).
 * Every action writes to the device first, so it works offline and syncs later (PRD §20.1).
 */
export function FoodLog({ clientId, localDate }: { clientId: string; localDate: string }) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const online = useOnline();
  const syncState = useSyncState(clientId);
  const yesterday = previousLocalDate(localDate);
  const entries = useEntries(clientId, localDate);
  const yesterdayEntries = useEntries(clientId, yesterday) ?? [];
  const favorites = useLiveQuery(() => favoritesOf(clientId), [clientId]) ?? [];

  const [editing, setEditing] = useState<Editing>({ kind: "closed" });
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [saveSource, setSaveSource] = useState<{
    entries: NutritionMacros[];
    name: string;
  } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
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

  // Each notice is new, so the live region announces a repeat of the same text too.
  const announce = (text: string, undo?: () => void) =>
    setNotice((prev) => ({ text, undo, seq: (prev?.seq ?? 0) + 1 }));
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timeout);
  }, [notice]);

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

  return (
    <section aria-labelledby="food-log-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="food-log-heading" className="text-lg font-semibold">
          {t("foodSection")}
        </h2>
        <SyncStatus state={syncState} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          className="h-12 gap-2 text-base lg:h-10"
          onClick={() => setEditing({ kind: "add" })}
        >
          <Plus className="size-5" aria-hidden="true" />
          {t("quickAdd")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12 gap-2 text-base lg:h-10"
          onClick={() => setFavoritesOpen(true)}
        >
          <Star className="size-5" aria-hidden="true" />
          {t("favorites")}
        </Button>
      </div>

      {entries === undefined ? null : entries.length === 0 ? (
        <div className="bg-card flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center">
          <p className="font-semibold">{t("noEntriesTitle")}</p>
          <p className="text-muted-foreground max-w-prose text-sm">{t("noEntriesBody")}</p>
          {canCopyYesterday && (
            <Button
              type="button"
              variant="secondary"
              className="mt-2 h-12 gap-2 lg:h-10"
              onClick={copyYesterday}
            >
              <Copy className="size-4" aria-hidden="true" />
              {t("copyYesterday")}
            </Button>
          )}
          {canCopyYesterday && (
            <p className="text-muted-foreground text-xs tabular-nums">
              {t("copyYesterdayHint", {
                count: yesterdayEntries.length,
                kcal: formatEnergy(tUnits, yesterdayTotals.kcal),
              })}
            </p>
          )}
        </div>
      ) : (
        <>
          <ul className="bg-card divide-border flex flex-col divide-y rounded-xl border">
            {entries.map((entry) => {
              const name = entry.name ?? t("unnamedEntry");
              const kcal = formatEnergy(tUnits, entry.kcal);
              return (
                <li key={entry.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto min-h-14 w-full justify-between gap-3 rounded-none px-4 py-2.5 text-left font-normal first:rounded-t-xl last:rounded-b-xl"
                    aria-label={t("editEntryLabel", { name, kcal })}
                    onClick={() => setEditing({ kind: "edit", entry })}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          "truncate font-medium",
                          entry.name === null && "text-muted-foreground",
                        )}
                      >
                        {name}
                      </span>
                      <MacroLine macros={entry} />
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{kcal}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            variant="ghost"
            className="h-12 gap-2 self-start lg:h-10"
            onClick={() => setSaveSource({ entries, name: "" })}
          >
            <Star className="size-4" aria-hidden="true" />
            {t("saveDayAsFavorite")}
          </Button>
        </>
      )}

      {/* Visible confirmation, with undo after a delete. Stays mounted so it is announced. */}
      <div className="flex items-center justify-between gap-3">
        <output className="text-muted-foreground text-sm">
          {notice ? `${notice.text}${notice.seq % 2 ? "\u00a0" : ""}` : ""}
        </output>
        {notice?.undo && (
          <Button
            type="button"
            variant="outline"
            className="h-12 shrink-0 lg:h-10"
            onClick={() => {
              const undo = notice.undo;
              setNotice(null);
              undo?.();
            }}
          >
            {t("undo")}
          </Button>
        )}
      </div>

      <FoodEntrySheet
        open={editing.kind !== "closed"}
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
    </section>
  );
}
