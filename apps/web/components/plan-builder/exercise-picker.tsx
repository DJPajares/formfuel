"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExerciseOption } from "@/lib/plan-types";

interface ExercisePickerProps {
  exercises: ExerciseOption[];
  onSelect: (exercise: ExerciseOption) => void;
  onClose: () => void;
}

/** Searchable exercise picker modal / bottom sheet using native showModal() for focus trapping. */
export function ExercisePicker({ exercises, onSelect, onClose }: ExercisePickerProps) {
  const t = useTranslations("PlanBuilder");
  const [query, setQuery] = useState("");
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    if (dialog && !dialog.open) dialog.showModal();
    searchRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      previousFocus?.focus();
    };
  }, []);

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
    <dialog
      ref={dialogRef}
      aria-labelledby="exercise-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-full max-w-none items-end justify-center border-0 bg-transparent p-0 text-inherit backdrop:bg-black/60 md:items-center md:p-4"
    >
      <button
        type="button"
        aria-label={t("closePicker")}
        className="fixed inset-0 cursor-default"
        tabIndex={-1}
        onClick={onClose}
      />
      <div className="bg-surface relative z-10 flex max-h-[85dvh] w-full flex-col gap-4 rounded-t-2xl border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:max-w-lg md:rounded-2xl md:border md:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="exercise-picker-title" className="text-lg font-semibold">
            {t("pickerTitle")}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label={t("closePicker")}
            onClick={onClose}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>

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

        <div className="flex flex-1 flex-col gap-1.5 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">{t("pickerEmpty")}</p>
          ) : (
            filtered.map((exercise) => (
              <button
                key={exercise.id}
                type="button"
                onClick={() => {
                  onSelect(exercise);
                  onClose();
                }}
                className="hover:bg-surface-raised focus-visible:ring-ring flex min-h-14 w-full flex-col items-start gap-0.5 rounded-lg border border-transparent px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3"
              >
                <span className="font-medium">{exercise.name}</span>
                <span className="text-muted-foreground text-sm">
                  {t("exerciseMeta", {
                    muscles: exercise.primaryMuscles.join(", "),
                    equipment: exercise.equipment,
                  })}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}
