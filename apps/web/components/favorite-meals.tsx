"use client";

import {
  FOOD_LIMITS,
  type FavoriteMealRecord,
  handsFromMacros,
  type NutritionLevel,
  type NutritionMacros,
  sumMacros,
} from "@formfuel/shared";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ErrorNotice } from "@/components/error-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatEnergy, formatGrams } from "@/lib/format";

/** "P 30 g · C 40 g · F 10 g", the compact macro line under an entry or meal. */
export function MacroLine({
  macros,
  level = "full",
}: {
  macros: NutritionMacros;
  /** The client's tracking level (PRD §12.3): only what it tracks is shown. */
  level?: NutritionLevel;
}) {
  // Truncates rather than widening its row on narrow phones.
  const t = useTranslations("Nutrition");
  const format = useFormatter();
  const hands = handsFromMacros(macros);
  return (
    <span className="text-muted-foreground block max-w-full truncate text-sm tabular-nums">
      {level === "portions"
        ? t("handsLine", {
            palm: format.number(hands.palm),
            cupped: format.number(hands.cupped),
            thumb: format.number(hands.thumb),
          })
        : level === "full"
          ? t("entryMacros", {
              protein: formatGrams(format, macros.proteinG),
              carbs: formatGrams(format, macros.carbsG),
              fat: formatGrams(format, macros.fatG),
            })
          : t("proteinOnly", { protein: formatGrams(format, macros.proteinG) })}
    </span>
  );
}

/** The saved meals: tap one to log it today (one tap), or remove it. */
export function FavoritesSheet({
  open,
  level = "full",
  favorites,
  onOpenChange,
  onAdd,
  onDelete,
}: {
  open: boolean;
  level?: NutritionLevel;
  favorites: FavoriteMealRecord[];
  onOpenChange: (open: boolean) => void;
  onAdd: (favorite: FavoriteMealRecord) => void;
  onDelete: (favorite: FavoriteMealRecord) => void;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
        <SheetHeader>
          <SheetTitle>{t("favoritesTitle")}</SheetTitle>
          <SheetDescription>
            {favorites.length > 0 ? t("favoritesDescription") : t("favoritesEmpty")}
          </SheetDescription>
        </SheetHeader>
        {favorites.length > 0 && (
          <ul className="flex flex-col gap-2 px-4">
            {favorites.map((favorite) => {
              const kcal = formatEnergy(tUnits, favorite.kcal);
              return (
                <li key={favorite.id} className="flex items-stretch gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-14 min-w-0 flex-1 justify-between gap-3 px-3 py-2 text-left"
                    aria-label={t("addFavoriteLabel", { name: favorite.name, kcal })}
                    onClick={() => onAdd(favorite)}
                  >
                    <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                      <span className="max-w-full truncate text-base font-medium">
                        {favorite.name}
                      </span>
                      <MacroLine macros={favorite} level={level} />
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-semibold tabular-nums">{kcal}</span>
                      <Plus className="text-primary size-5" aria-hidden="true" />
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-14 shrink-0 lg:size-11"
                    aria-label={t("deleteFavoriteLabel", { name: favorite.name })}
                    onClick={() => onDelete(favorite)}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Names a new favorite meal made from one entry or a day's entries. */
export function SaveFavoriteSheet({
  source,
  onOpenChange,
  onSave,
}: {
  /** The entries to save as one meal, and the name to start from; null when closed. */
  source: { entries: NutritionMacros[]; name: string } | null;
  onOpenChange: (open: boolean) => void;
  onSave: (name: string, entries: NutritionMacros[]) => void;
}) {
  const t = useTranslations("Nutrition");
  return (
    <Sheet open={source !== null} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
        {source && <SaveFavoriteForm source={source} onSave={onSave} />}
      </SheetContent>
    </Sheet>
  );
}

function SaveFavoriteForm({
  source,
  onSave,
}: {
  source: { entries: NutritionMacros[]; name: string };
  onSave: (name: string, entries: NutritionMacros[]) => void;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const id = useId();
  const [name, setName] = useState(source.name);
  const [missing, setMissing] = useState(false);
  const totals = sumMacros(source.entries);
  // The server stores one meal within the same limits as one entry.
  const tooLarge =
    totals.kcal > FOOD_LIMITS.kcalMax ||
    Math.max(totals.proteinG, totals.carbsG, totals.fatG) > FOOD_LIMITS.gramsMax;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tooLarge) return;
    if (!name.trim()) {
      setMissing(true);
      return;
    }
    onSave(name, source.entries);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <SheetHeader>
        <SheetTitle>{t("favoriteTitle")}</SheetTitle>
        <SheetDescription>
          {t("favoriteDescription", {
            count: source.entries.length,
            kcal: formatEnergy(tUnits, totals.kcal),
          })}
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-2 px-4">
        <Label htmlFor={`${id}-name`}>{t("favoriteNameLabel")}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setMissing(false);
          }}
          maxLength={FOOD_LIMITS.nameMaxLength}
          placeholder={t("favoriteNamePlaceholder")}
          autoComplete="off"
          required
          aria-invalid={missing || undefined}
          aria-describedby={missing ? `${id}-error` : undefined}
          className="h-12 text-base lg:h-10"
        />
        {missing && <ErrorNotice id={`${id}-error`}>{t("favoriteNameRequired")}</ErrorNotice>}
        {tooLarge && <ErrorNotice>{t("favoriteTooLarge")}</ErrorNotice>}
      </div>
      <SheetFooter>
        <Button type="submit" className="h-12 w-full text-base lg:h-10" disabled={tooLarge}>
          {t("save")}
        </Button>
      </SheetFooter>
    </form>
  );
}
