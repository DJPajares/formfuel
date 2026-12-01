"use client";

import { EQUIPMENT, isEquipment, isMuscle, MUSCLES } from "@formfuel/shared";
import { Library, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { ExerciseDemo } from "@/components/exercise-demo";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { ExerciseForm } from "./exercise-form";
import type { LibraryExercise } from "./types";

const ALL = "all";

/**
 * The coach's Exercises page (PRD §7.1): the global library plus their own exercises, with search
 * and muscle and equipment filters. Only their own exercises can be edited or deleted.
 */
export function ExerciseLibrary() {
  const t = useTranslations("Exercises");
  const tMuscle = useTranslations("Muscles");
  const tEquipment = useTranslations("Equipment");
  const format = useFormatter();

  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [exercises, setExercises] = useState<LibraryExercise[]>([]);
  const [query, setQuery] = useState("");
  const [muscle, setMuscle] = useState<string>(ALL);
  const [equipment, setEquipment] = useState<string>(ALL);
  // The form stays mounted while it animates closed; `formKey` gives each open a fresh draft.
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LibraryExercise | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<{ id: string; message: string } | null>(null);
  // Keyboard focus would fall to the page when the confirm buttons replace the trash button (and
  // back), so each swap moves it to the button that takes its place.
  const focusAfterRender = useRef<string | null>(null);
  const newButtonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    if (target === "new") newButtonRef.current?.focus();
    else document.getElementById(target)?.focus();
  });

  useEffect(() => {
    if (state !== "loading") return;
    let active = true;
    void api.exercises
      .$get({ query: {} })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setState("failed");
        const data = (await res.json()) as { exercises: LibraryExercise[] };
        if (!active) return;
        setExercises(data.exercises);
        setState("ready");
      })
      .catch(() => {
        if (active) setState("failed");
      });
    return () => {
      active = false;
    };
  }, [state]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises.filter(
      (ex) =>
        (!q || ex.name.toLowerCase().includes(q)) &&
        (muscle === ALL ||
          ex.primaryMuscles.includes(muscle) ||
          ex.secondaryMuscles.includes(muscle)) &&
        (equipment === ALL || ex.equipment === equipment),
    );
  }, [exercises, query, muscle, equipment]);

  const muscleItems = [
    { value: ALL, label: t("allMuscles") },
    ...MUSCLES.map((value) => ({ value, label: tMuscle(value) })),
  ];
  const equipmentItems = [
    { value: ALL, label: t("allEquipment") },
    ...EQUIPMENT.map((value) => ({ value, label: tEquipment(value) })),
  ];

  const muscleLabel = (m: string) => (isMuscle(m) ? tMuscle(m) : m);
  const equipmentLabel = (e: string) => (isEquipment(e) ? tEquipment(e) : e);

  function openForm(exercise: LibraryExercise | null) {
    setEditing(exercise);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function onSaved(saved: LibraryExercise) {
    setExercises((prev) =>
      [...prev.filter((ex) => ex.id !== saved.id), saved].toSorted((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
    setFormOpen(false);
  }

  async function deleteExercise(exercise: LibraryExercise) {
    setDeletingId(exercise.id);
    setDeleteError(null);
    try {
      const res = await api.exercises[":id"].$delete({ param: { id: exercise.id } });
      if (res.status === 409) {
        setDeleteError({ id: exercise.id, message: t("deleteInUse", { name: exercise.name }) });
        setConfirmDeleteId(null);
        focusAfterRender.current = `delete-${exercise.id}`;
      } else if (!res.ok && res.status !== 404) {
        setDeleteError({ id: exercise.id, message: t("deleteFailed") });
      } else {
        // 404: it was already deleted elsewhere, so it leaves the list either way.
        setExercises((prev) => prev.filter((ex) => ex.id !== exercise.id));
        setConfirmDeleteId(null);
        focusAfterRender.current = "new";
      }
    } catch {
      setDeleteError({ id: exercise.id, message: t("deleteFailed") });
    } finally {
      setDeletingId(null);
    }
  }

  if (state === "loading") return <LoadingState rows={4} />;
  if (state === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setState("loading")}
      />
    );
  }

  const filtering = query.trim() !== "" || muscle !== ALL || equipment !== ALL;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        <div className="relative md:min-w-56 md:flex-1">
          <Search
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            className="h-11 pl-9 text-base lg:h-9 lg:text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 md:flex">
          <Select items={muscleItems} value={muscle} onValueChange={(v) => setMuscle(v ?? ALL)}>
            <SelectTrigger aria-label={t("muscleFilter")} className="h-11 w-full md:w-44 lg:h-9">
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
            value={equipment}
            onValueChange={(v) => setEquipment(v ?? ALL)}
          >
            <SelectTrigger aria-label={t("equipmentFilter")} className="h-11 w-full md:w-44 lg:h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {equipmentItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          className="h-11 gap-1.5 md:w-auto lg:h-9"
          ref={newButtonRef}
          onClick={() => openForm(null)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("newExercise")}
        </Button>
      </div>

      <p className="text-muted-foreground text-sm" aria-live="polite">
        {t("count", { count: filtered.length })}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Library}
          title={filtering ? t("emptyTitle") : t("emptyLibraryTitle")}
          description={filtering ? t("emptyBody") : t("emptyLibraryBody")}
          action={
            filtering ? (
              <Button
                type="button"
                variant="outline"
                className="mt-2 h-11 w-full md:w-auto"
                onClick={() => {
                  setQuery("");
                  setMuscle(ALL);
                  setEquipment(ALL);
                }}
              >
                {t("clearFilters")}
              </Button>
            ) : (
              <Button
                type="button"
                className="mt-2 h-11 w-full md:w-auto"
                onClick={() => openForm(null)}
              >
                {t("newExercise")}
              </Button>
            )
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((exercise) => {
            const confirming = confirmDeleteId === exercise.id;
            const deleting = deletingId === exercise.id;
            const error = deleteError?.id === exercise.id ? deleteError.message : null;
            return (
              <li key={exercise.id} className="bg-card flex flex-col gap-3 rounded-xl border p-4">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-base font-semibold">{exercise.name}</h2>
                    {exercise.isCustom && (
                      <span className="bg-primary/15 text-foreground shrink-0 rounded-full px-2 py-0.5 text-xs font-medium">
                        {t("yours")}
                      </span>
                    )}
                  </div>
                  <dl className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
                    <dt>{t("primaryLabel")}</dt>
                    <dd className="text-foreground">
                      {format.list(exercise.primaryMuscles.map(muscleLabel))}
                    </dd>
                    {exercise.secondaryMuscles.length > 0 && (
                      <>
                        <dt>{t("secondaryLabel")}</dt>
                        <dd>{format.list(exercise.secondaryMuscles.map(muscleLabel))}</dd>
                      </>
                    )}
                    <dt>{t("equipmentLabel")}</dt>
                    <dd>{equipmentLabel(exercise.equipment)}</dd>
                  </dl>
                </div>

                {exercise.defaultCues.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <h3 className="text-muted-foreground text-sm">{t("cuesLabel")}</h3>
                    <ul className="list-disc pl-5 text-sm">
                      {exercise.defaultCues.map((cue, index) => (
                        // Cues are plain strings that may repeat; their order is fixed here.
                        // oxlint-disable-next-line react/no-array-index-key -- static, never reordered
                        <li key={index}>{cue}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <ExerciseDemo name={exercise.name} videoUrl={exercise.videoUrl} />

                {error && <ErrorNotice>{error}</ErrorNotice>}

                {exercise.isCustom && (
                  <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t pt-2.5">
                    {confirming ? (
                      <>
                        <p className="mr-auto basis-full text-sm md:basis-auto">
                          {t("deletePrompt", { name: exercise.name })}
                        </p>
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-11 lg:h-9"
                          disabled={deleting}
                          id={`keep-${exercise.id}`}
                          onClick={() => {
                            setConfirmDeleteId(null);
                            focusAfterRender.current = `delete-${exercise.id}`;
                          }}
                        >
                          {t("cancelDelete")}
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          className="h-11 lg:h-9"
                          focusableWhenDisabled
                          disabled={deleting}
                          onClick={() => void deleteExercise(exercise)}
                        >
                          {deleting ? t("deleting") : t("confirmDelete")}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-9"
                          aria-label={t("edit", { name: exercise.name })}
                          onClick={() => openForm(exercise)}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-9"
                          id={`delete-${exercise.id}`}
                          aria-label={t("delete", { name: exercise.name })}
                          onClick={() => {
                            setDeleteError(null);
                            setConfirmDeleteId(exercise.id);
                            focusAfterRender.current = `keep-${exercise.id}`;
                          }}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ExerciseForm
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        exercise={editing}
        onSaved={onSaved}
      />
    </div>
  );
}
