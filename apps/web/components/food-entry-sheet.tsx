"use client";

import { FOOD_LIMITS, type FoodEntryRecord } from "@formfuel/shared";
import { Star, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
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
import type { FoodInput } from "@/lib/offline/food";
import { cn } from "@/lib/utils";

/** Bottom sheet on phones; centered modal from tablet up (via SheetContent). */
export const FOOD_SHEET_CLASS =
  "max-h-[90dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4";

type Fields = Record<"name" | "kcal" | "proteinG" | "carbsG" | "fatG", string>;

const MACRO_FIELDS = ["proteinG", "carbsG", "fatG"] as const;
type MacroField = (typeof MACRO_FIELDS)[number];

function toFields(entry: FoodEntryRecord | null): Fields {
  if (!entry) return { name: "", kcal: "", proteinG: "", carbsG: "", fatG: "" };
  return {
    name: entry.name ?? "",
    kcal: String(entry.kcal),
    proteinG: String(entry.proteinG),
    carbsG: String(entry.carbsG),
    fatG: String(entry.fatG),
  };
}

/**
 * A typed number; blank is `blank`, anything unreadable is null. Grams take a comma as the decimal
 * point ("12,5"); calories are whole, so a comma there groups thousands ("1,000").
 */
function readNumber(raw: string, comma: "decimal" | "thousands"): number | "blank" | null {
  const trimmed = raw.trim().replace(/,/g, comma === "decimal" ? "." : "");
  if (!trimmed) return "blank";
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

type NumberField = "kcal" | (typeof MACRO_FIELDS)[number];

/** The entry, or the fields that can't be saved (kcal: whole 0 to 20,000; grams: 0 to 2,000). */
function parse(fields: Fields): { input: FoodInput } | { bad: Set<NumberField> } {
  const bad = new Set<NumberField>();
  const kcal = readNumber(fields.kcal, "thousands");
  if (
    kcal === null ||
    kcal === "blank" ||
    !Number.isInteger(kcal) ||
    kcal < 0 ||
    kcal > FOOD_LIMITS.kcalMax
  ) {
    bad.add("kcal");
  }
  const grams: number[] = [];
  for (const field of MACRO_FIELDS) {
    const value = readNumber(fields[field], "decimal");
    const g = value === "blank" ? 0 : value;
    if (g === null || g < 0 || g > FOOD_LIMITS.gramsMax) bad.add(field);
    grams.push(g ?? 0);
  }
  if (bad.size > 0 || typeof kcal !== "number") return { bad };
  const [proteinG = 0, carbsG = 0, fatG = 0] = grams;
  return { input: { name: fields.name.trim() || null, kcal, proteinG, carbsG, fatG } };
}

/**
 * Quick-add or edit one food entry: optional name, kcal, and macros (blank is zero). Editing also
 * offers delete and save-as-favorite. The sheet closes as soon as the change is saved locally.
 * `macroFields` are the macros the client's tracking level asks for (PRD §12.3); hidden ones keep
 * the entry's values, or zero for a new entry.
 */
export function FoodEntrySheet({
  open,
  entry,
  macroFields = MACRO_FIELDS,
  onOpenChange,
  onSave,
  onDelete,
  onSaveFavorite,
}: {
  open: boolean;
  /** The entry being edited, or null to add a new one. */
  entry: FoodEntryRecord | null;
  macroFields?: readonly MacroField[];
  onOpenChange: (open: boolean) => void;
  onSave: (input: FoodInput) => void;
  onDelete: (entry: FoodEntryRecord) => void;
  onSaveFavorite: (entry: FoodEntryRecord) => void;
}) {
  const t = useTranslations("Nutrition");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
        {/* Keyed so each opening starts from the entry's current values. */}
        {open && (
          <EntryForm
            key={entry?.id ?? "new"}
            entry={entry}
            macroFields={macroFields}
            onSave={onSave}
            onDelete={onDelete}
            onSaveFavorite={onSaveFavorite}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** The entry form. `embedded` drops the sheet title, for use inside another sheet. */
export function EntryForm({
  entry,
  macroFields = MACRO_FIELDS,
  embedded = false,
  onSave,
  onDelete,
  onSaveFavorite,
}: {
  entry: FoodEntryRecord | null;
  macroFields?: readonly MacroField[];
  embedded?: boolean;
  onSave: (input: FoodInput) => void;
  onDelete?: (entry: FoodEntryRecord) => void;
  onSaveFavorite?: (entry: FoodEntryRecord) => void;
}) {
  const t = useTranslations("Nutrition");
  const id = useId();
  const [fields, setFields] = useState<Fields>(() => toFields(entry));
  const [bad, setBad] = useState<Set<NumberField>>(() => new Set());
  const kcalErrorId = `${id}-kcal-error`;
  const gramsErrorId = `${id}-grams-error`;
  const gramsBad = MACRO_FIELDS.some((field) => bad.has(field));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parse(fields);
    if ("bad" in result) {
      setBad(result.bad);
      return;
    }
    onSave(result.input);
  }

  const set = (key: keyof Fields) => (event: { target: { value: string } }) => {
    setFields((prev) => ({ ...prev, [key]: event.target.value }));
    if (key !== "name" && bad.has(key)) {
      setBad((prev) => new Set([...prev].filter((field) => field !== key)));
    }
  };

  const numberProps = (key: NumberField) => ({
    id: `${id}-${key}`,
    value: fields[key],
    onChange: set(key),
    autoComplete: "off",
    "aria-invalid": bad.has(key) || undefined,
    "aria-describedby": bad.has(key) ? (key === "kcal" ? kcalErrorId : gramsErrorId) : undefined,
    className: "h-12 text-base tabular-nums lg:h-10",
  });

  const macroInput = (key: MacroField) => (
    <div key={key} className="flex flex-col gap-2">
      <Label htmlFor={`${id}-${key}`}>
        {t(key === "proteinG" ? "proteinLabel" : key === "carbsG" ? "carbsLabel" : "fatLabel")}
      </Label>
      <Input {...numberProps(key)} inputMode="decimal" />
    </div>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {embedded ? (
        <p className="text-muted-foreground px-4 text-sm">{t("numbersDescription")}</p>
      ) : (
        <SheetHeader>
          <SheetTitle>{entry ? t("editEntryTitle") : t("addEntryTitle")}</SheetTitle>
          <SheetDescription>{t("entryFormDescription")}</SheetDescription>
        </SheetHeader>
      )}

      <div className="flex flex-col gap-4 px-4">
        <div className={cn("grid gap-3", macroFields.length === 1 && "grid-cols-2")}>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-kcal`}>{t("kcalLabel")}</Label>
            <Input {...numberProps("kcal")} inputMode="numeric" required />
          </div>
          {macroFields.length === 1 && macroInput(macroFields[0]!)}
        </div>
        {macroFields.length > 1 && (
          <div className="grid grid-cols-3 gap-3">{macroFields.map(macroInput)}</div>
        )}
        {bad.has("kcal") && <ErrorNotice id={kcalErrorId}>{t("kcalInvalid")}</ErrorNotice>}
        {gramsBad && <ErrorNotice id={gramsErrorId}>{t("gramsInvalid")}</ErrorNotice>}
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-name`}>{t("nameLabel")}</Label>
          <Input
            id={`${id}-name`}
            value={fields.name}
            onChange={set("name")}
            maxLength={FOOD_LIMITS.nameMaxLength}
            placeholder={t("namePlaceholder")}
            autoComplete="off"
            className="h-12 text-base lg:h-10"
          />
        </div>
      </div>

      <SheetFooter className="gap-2">
        <Button type="submit" className="h-12 w-full text-base lg:h-10">
          {entry ? t("save") : t("add")}
        </Button>
        {entry && onSaveFavorite && onDelete && (
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-12 gap-2 lg:h-10"
              onClick={() => onSaveFavorite(entry)}
            >
              <Star className="size-4" aria-hidden="true" />
              {t("saveAsFavorite")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-12 gap-2 lg:h-10"
              onClick={() => onDelete(entry)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {t("delete")}
            </Button>
          </div>
        )}
      </SheetFooter>
    </form>
  );
}
