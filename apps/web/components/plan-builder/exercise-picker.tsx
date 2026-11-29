"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ExerciseOption } from "@/lib/plan-types";

interface ExercisePickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercises: ExerciseOption[];
  onSelect: (exercise: ExerciseOption) => void;
}

/** Searchable exercise picker: a bottom sheet on phone, a centered dialog on tablet and desktop. */
export function ExercisePicker({ open, onOpenChange, exercises, onSelect }: ExercisePickerProps) {
  const t = useTranslations("PlanBuilder");
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return exercises;
    return exercises.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) ||
        ex.equipment.toLowerCase().includes(q) ||
        ex.primaryMuscles.some((m) => m.toLowerCase().includes(q)) ||
        ex.secondaryMuscles.some((m) => m.toLowerCase().includes(q)),
    );
  }, [exercises, query]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) setQuery("");
      }}
    >
      <DialogContent
        initialFocus={searchRef}
        closeLabel={t("closePicker")}
        className="bg-surface top-auto bottom-0 left-0 flex max-h-[85dvh] w-full max-w-none translate-x-0 sm:max-w-none translate-y-0 flex-col gap-4 rounded-none rounded-t-2xl p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-base data-closed:slide-out-to-bottom-8 data-open:slide-in-from-bottom-8 md:top-1/2 md:bottom-auto md:left-1/2 md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:p-5 md:data-closed:slide-out-to-bottom-0 md:data-open:slide-in-from-bottom-0"
      >
        <DialogTitle className="pr-12 text-lg leading-normal font-semibold">
          {t("pickerTitle")}
        </DialogTitle>

        <div className="relative">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("pickerSearchPlaceholder")}
            aria-label={t("pickerSearchPlaceholder")}
            className="h-11 pl-9 text-base lg:text-sm"
          />
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">{t("pickerEmpty")}</p>
          ) : (
            filtered.map((exercise) => (
              <Button
                key={exercise.id}
                type="button"
                variant="ghost"
                onClick={() => {
                  onSelect(exercise);
                  onOpenChange(false);
                }}
                className="h-auto min-h-14 w-full flex-col items-start justify-center gap-0.5 px-3 py-2 text-left text-base whitespace-normal"
              >
                <span className="font-medium">{exercise.name}</span>
                <span className="text-muted-foreground text-sm font-normal">
                  {t("exerciseMeta", {
                    muscles: exercise.primaryMuscles.join(", "),
                    equipment: exercise.equipment,
                  })}
                </span>
              </Button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
