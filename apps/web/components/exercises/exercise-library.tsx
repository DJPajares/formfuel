"use client";

import {
  EQUIPMENT,
  type EquipmentFilter,
  EQUIPMENT_FILTER_GROUPS,
  EXERCISE_CATEGORIES,
  type ExerciseCategory,
  isEquipment,
  isEquipmentFilter,
  isExerciseCategory,
  isMuscle,
  MUSCLE_GROUPS,
  type MuscleGroup,
  searchExercises,
} from "@formfuel/shared";
import { Library, Pencil, Play, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import * as m from "motion/react-m";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FLOATING_ACTION, FloatingAction } from "@/components/floating-action";
import { PageHeader } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { ExerciseDemo } from "@/components/exercise-demo";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { SPRING_GENTLE } from "@/lib/motion";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { ExerciseForm } from "./exercise-form";
import type { LibraryExercise } from "./types";
import { MuscleZoom } from "@/components/muscle-zoom";

const ALL = "all";
type Scope = "all" | "custom";
const EQUIPMENT_GROUP_KEYS = Object.keys(
  EQUIPMENT_FILTER_GROUPS,
) as (keyof typeof EQUIPMENT_FILTER_GROUPS)[];

/**
 * Redesigned Coach Exercises page ("Movement Library", PRD §7.1):
 * - Library Hero with live counts and "+ New exercise" CTA
 * - Calm search + All / My custom pills + Equipment filter (with Free weights & Machines groups)
 * - Primary Category pills (All / Strength / Cardio / Warm-up / Stretching)
 * - Focused muscle group filter pills + one-tap Reset
 * - Visual Exercise Cards grid opening a consistent bottom drawer (Preview / Edit / Delete)
 * - Guided 2-step Exercise Studio bottom drawer for creating and editing custom exercises
 */
export function ExerciseLibrary() {
  const t = useTranslations("Exercises");
  const tMuscle = useTranslations("Muscles");
  const tGroup = useTranslations("MuscleGroups");
  const tEquipment = useTranslations("Equipment");
  const tEquipmentGroup = useTranslations("EquipmentGroups");
  const tCategory = useTranslations("ExerciseCategories");

  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [exercises, setExercises] = useState<LibraryExercise[]>([]);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [category, setCategory] = useState<ExerciseCategory | null>(null);
  const [group, setGroup] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<EquipmentFilter | null>(null);

  // The previewed exercise stays rendered while the sheet animates closed (even after a delete).
  const [preview, setPreview] = useState<LibraryExercise | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<LibraryExercise | null>(null);
  const [formKey, setFormKey] = useState(0);

  const newButtonRef = useRef<HTMLButtonElement | null>(null);
  const [newButton, setNewButton] = useState<HTMLButtonElement | null>(null);
  const keepNewButton = useCallback((button: HTMLButtonElement | null) => {
    newButtonRef.current = button;
    setNewButton(button);
  }, []);
  // Where focus goes when the form closes: the button that opened it, or New exercise.
  const formOpener = useRef<HTMLButtonElement | null>(null);
  // Elements that unmount while focused (Delete / Keep swap) hand focus to their replacement.
  const focusAfterRender = useRef<string | null>(null);
  // Set when the preview closes because its exercise was deleted or the form replaced it.
  const previewLeftFor = useRef<"form" | "deleted" | null>(null);

  useEffect(() => {
    const target = focusAfterRender.current;
    if (!target) return;
    focusAfterRender.current = null;
    document.getElementById(target)?.focus();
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

  useRevalidateOnReturn(() => {
    void api.exercises
      .$get({ query: {} })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { exercises: LibraryExercise[] };
        setExercises(data.exercises);
      })
      .catch(() => undefined);
  }, state === "ready");

  const customCount = useMemo(() => exercises.filter((ex) => ex.isCustom).length, [exercises]);
  const libraryCount = exercises.length - customCount;

  const muscleLabel = (value: string) => (isMuscle(value) ? tMuscle(value) : value);
  const equipmentLabel = (value: string) => (isEquipment(value) ? tEquipment(value) : value);
  const categoryLabel = (value: string) =>
    isExerciseCategory(value) ? tCategory(value) : tCategory("strength");

  const filtered = useMemo(() => {
    const scoped = scope === "all" ? exercises : exercises.filter((ex) => ex.isCustom);
    return searchExercises(
      scoped,
      query,
      {
        muscle: (muscleId) => (isMuscle(muscleId) ? tMuscle(muscleId) : muscleId),
        equipment: (e) => (isEquipment(e) ? tEquipment(e) : e),
        category: (c) => (isExerciseCategory(c) ? tCategory(c) : tCategory("strength")),
      },
      { category, group, equipment },
    ) as LibraryExercise[];
  }, [exercises, scope, query, category, group, equipment, tMuscle, tEquipment, tCategory]);

  const equipmentItems = [
    { value: ALL, label: t("allEquipment") },
    ...EQUIPMENT_GROUP_KEYS.map((value) => ({ value, label: tEquipmentGroup(value) })),
    ...EQUIPMENT.map((value) => ({ value, label: tEquipment(value) })),
  ];

  const hasActiveFilters =
    query.trim() !== "" ||
    scope !== "all" ||
    category !== null ||
    group !== null ||
    equipment !== null;

  const previewExercise = preview
    ? (exercises.find((ex) => ex.id === preview.id) ?? preview)
    : null;

  function openPreview(exercise: LibraryExercise) {
    previewLeftFor.current = null;
    setPreview(exercise);
    setPreviewOpen(true);
    setConfirmDelete(false);
    setDeleteError(null);
  }

  function closePreview() {
    if (deleting) return;
    setPreviewOpen(false);
  }

  function openForm(exercise: LibraryExercise | null, opener = newButtonRef.current) {
    formOpener.current = opener;
    if (previewOpen) previewLeftFor.current = "form";
    setPreviewOpen(false);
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
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await api.exercises[":id"].$delete({ param: { id: exercise.id } });
      if (res.status === 409) {
        setDeleteError(t("deleteInUse", { name: exercise.name }));
        focusAfterRender.current = "exercise-preview-delete";
        setConfirmDelete(false);
      } else if (!res.ok && res.status !== 404) {
        setDeleteError(t("deleteFailed"));
      } else {
        setExercises((prev) => prev.filter((ex) => ex.id !== exercise.id));
        previewLeftFor.current = "deleted";
        setPreviewOpen(false);
      }
    } catch {
      setDeleteError(t("deleteFailed"));
    } finally {
      setDeleting(false);
    }
  }

  function clearFilters() {
    setQuery("");
    setScope("all");
    setCategory(null);
    setGroup(null);
    setEquipment(null);
  }

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className="flex max-w-5xl flex-col gap-5"
    >
      <PageHeader title={t("title")} />

      {/* Library Hero Card */}
      <section className="bg-surface digest-hero-steady flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 md:p-6">
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-bold tracking-tight">{t("heroEyebrow")}</h2>
          {state === "ready" && (
            <p className="text-muted-foreground text-base md:text-sm">
              {t("heroSummary", {
                total: exercises.length,
                custom: customCount,
                library: libraryCount,
              })}
            </p>
          )}
        </div>

        <Button
          ref={keepNewButton}
          size="lg"
          className="h-11 lg:h-9 w-full shrink-0 gap-1.5 rounded-full px-5 text-sm font-semibold motion-safe:active:scale-[0.99] sm:w-auto"
          onClick={() => openForm(null)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("newExercise")}
        </Button>
        <FloatingAction anchor={newButton}>
          <Button
            className={FLOATING_ACTION}
            onClick={(event) => openForm(null, event.currentTarget)}
          >
            <Plus className="size-5.5" strokeWidth={2.5} aria-hidden="true" />
            {t("newExercise")}
          </Button>
        </FloatingAction>
      </section>

      {state === "loading" && <LoadingState rows={3} />}

      {state === "failed" && (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setState("loading")}
        />
      )}

      {state === "ready" && exercises.length === 0 && (
        <EmptyState
          icon={Library}
          title={t("emptyLibraryTitle")}
          description={t("emptyLibraryBody")}
        />
      )}

      {state === "ready" && exercises.length > 0 && (
        <>
          {/* Calm Search + Scope + Muscle + Equipment Filter Strip */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("searchPlaceholder")}
                  aria-label={t("searchLabel")}
                  className="bg-surface h-11 rounded-full pl-10 text-base lg:h-10 lg:text-sm"
                />
              </div>

              <fieldset className="flex items-center gap-1.5 border-0 p-0">
                <legend className="sr-only">{t("scopeLabel")}</legend>
                {(
                  [
                    { id: "all", label: t("scopeAll", { count: exercises.length }) },
                    { id: "custom", label: t("scopeCustom", { count: customCount }) },
                  ] as const
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <Button
                      key={item.id}
                      type="button"
                      variant={active ? "default" : "outline"}
                      aria-pressed={active}
                      className="h-11 rounded-full px-4 text-sm font-semibold lg:h-9"
                      onClick={() => setScope(item.id)}
                    >
                      {item.label}
                    </Button>
                  );
                })}
              </fieldset>

              <Select
                items={equipmentItems}
                value={equipment ?? ALL}
                onValueChange={(value) =>
                  setEquipment(value && isEquipmentFilter(value) ? value : null)
                }
              >
                <SelectTrigger
                  aria-label={t("equipmentFilter")}
                  className="bg-surface h-11 w-full rounded-full px-4 text-sm sm:w-48 lg:h-10"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("allEquipment")}</SelectItem>
                  {EQUIPMENT_GROUP_KEYS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {tEquipmentGroup(value)}
                    </SelectItem>
                  ))}
                  <SelectSeparator />
                  {EQUIPMENT.map((value) => (
                    <SelectItem key={value} value={value}>
                      {tEquipment(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-muted-foreground hover:text-foreground h-11 shrink-0 gap-1 rounded-full px-3 text-sm lg:h-9"
                  onClick={clearFilters}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  {t("resetFilters")}
                </Button>
              )}
            </div>

            {/* Primary Category Pills (Strength / Cardio / Warm-up / Stretching) */}
            <ScrollShadow orientation="horizontal" size={24} className="-mx-1 max-w-full px-1 py-1">
              <fieldset className="flex w-max items-center gap-1.5 border-0 p-0">
                <legend className="sr-only">{t("categoryFilterLabel")}</legend>
                {([null, ...EXERCISE_CATEGORIES] as const).map((item) => {
                  const active = category === item;
                  return (
                    <Button
                      key={item ?? ALL}
                      type="button"
                      variant={active ? "default" : "outline"}
                      aria-pressed={active}
                      className="h-11 shrink-0 rounded-full px-4 text-sm font-semibold lg:h-9"
                      onClick={() => setCategory(item)}
                    >
                      {item === null ? t("allCategories") : tCategory(item)}
                    </Button>
                  );
                })}
              </fieldset>
            </ScrollShadow>

            {/* Focused Muscle Group Pills */}
            <ScrollShadow orientation="horizontal" size={24} className="-mx-1 max-w-full px-1 py-1">
              <fieldset className="flex w-max items-center gap-1.5 border-0 p-0">
                <legend className="sr-only">{t("muscleFilterLabel")}</legend>
                {([null, ...MUSCLE_GROUPS] as const).map((item) => {
                  const active = group === item;
                  return (
                    <Button
                      key={item ?? ALL}
                      type="button"
                      variant={active ? "secondary" : "outline"}
                      aria-pressed={active}
                      className={
                        active
                          ? "bg-primary/15 text-primary border-primary/40 h-11 shrink-0 rounded-full px-3.5 text-sm font-semibold lg:h-9"
                          : "bg-surface text-muted-foreground h-11 shrink-0 rounded-full px-3.5 text-sm font-medium lg:h-9"
                      }
                      onClick={() => setGroup(item)}
                    >
                      {item === null ? t("allMuscles") : tGroup(item)}
                    </Button>
                  );
                })}
              </fieldset>
            </ScrollShadow>
          </div>

          <p className="sr-only" aria-live="polite">
            {t("count", { count: filtered.length })}
          </p>

          {/* Filtered Empty State or Visual Cards Grid */}
          {filtered.length === 0 ? (
            <EmptyState
              icon={Library}
              title={t("emptyTitle")}
              description={t("emptyBody")}
              action={
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-full px-5"
                  onClick={clearFilters}
                >
                  {t("clearFilters")}
                </Button>
              }
            />
          ) : (
            <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-3.5 lg:grid-cols-3">
              {filtered.map((ex) => (
                <li key={ex.id}>
                  <article className="bg-surface digest-tile has-[:focus-visible]:ring-ring relative flex h-full items-start gap-3 rounded-2xl border p-3 has-[:focus-visible]:ring-2 md:gap-4 md:p-4">
                    <ExerciseThumb
                      primary={ex.primaryMuscles}
                      secondary={ex.secondaryMuscles}
                      className="h-16 w-21 md:h-18 md:w-24"
                    />

                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="min-w-0 text-base font-semibold tracking-tight">
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => openPreview(ex)}
                            className="h-auto p-0 text-left text-base font-semibold tracking-tight whitespace-normal [overflow-wrap:anywhere] hover:bg-transparent focus-visible:ring-0 active:not-aria-[haspopup]:translate-none after:absolute after:inset-0 after:rounded-2xl"
                          >
                            {ex.name}
                          </Button>
                        </h2>
                        {ex.isCustom && (
                          <span className="bg-primary/15 text-foreground shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold">
                            {t("yours")}
                          </span>
                        )}
                      </div>

                      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
                        <span>
                          {t("cardMeta", {
                            category: categoryLabel(ex.category),
                            equipment: equipmentLabel(ex.equipment),
                            cues: ex.defaultCues.length,
                          })}
                        </span>
                        {(ex.videoUrl || ex.animationClip) && (
                          <span className="text-foreground inline-flex items-center gap-1 font-medium">
                            <Play className="size-3.5" aria-hidden="true" />
                            {t("demoBadge")}
                          </span>
                        )}
                      </p>

                      <div className="flex flex-wrap gap-1.5">
                        {ex.primaryMuscles.map((tag) => (
                          <span
                            key={tag}
                            className="bg-primary/15 text-primary rounded-full px-2.5 py-0.5 text-sm font-medium"
                          >
                            {muscleLabel(tag)}
                          </span>
                        ))}
                        {ex.secondaryMuscles.slice(0, 1).map((tag) => (
                          <span
                            key={tag}
                            className="bg-surface-raised text-muted-foreground rounded-full px-2.5 py-0.5 text-sm"
                          >
                            {muscleLabel(tag)}
                          </span>
                        ))}
                      </div>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {/* Exercise Detail Preview Bottom Drawer */}
      <Sheet
        open={previewOpen}
        onOpenChange={(next) => {
          if (!next) closePreview();
        }}
      >
        <SheetContent
          side="bottom"
          scrollable
          className={FOOD_SHEET_CLASS}
          closeLabel={t("formClose")}
          finalFocus={() => {
            const reason = previewLeftFor.current;
            previewLeftFor.current = null;
            // The form takes focus itself; after a delete the card that opened the sheet is gone.
            if (reason === "form") return false;
            if (reason === "deleted") return newButtonRef.current;
            return true;
          }}
        >
          {previewExercise && (
            <div className="flex flex-col gap-4 px-4 pt-3">
              <SheetHeader className="p-0 pr-12 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetDescription className="text-primary text-sm font-semibold tracking-wider uppercase">
                    {t("previewMeta", {
                      category: categoryLabel(previewExercise.category),
                      equipment: equipmentLabel(previewExercise.equipment),
                    })}
                  </SheetDescription>
                  {previewExercise.isCustom && (
                    <span className="bg-primary/15 text-foreground rounded-full px-2.5 py-0.5 text-sm font-semibold">
                      {t("yours")}
                    </span>
                  )}
                </div>
                <SheetTitle className="mt-1 text-xl font-bold tracking-tight">
                  {previewExercise.name}
                </SheetTitle>
              </SheetHeader>

              {(previewExercise.videoUrl || previewExercise.animationClip) && (
                <ExerciseDemo
                  name={previewExercise.name}
                  videoUrl={previewExercise.videoUrl}
                  animationClip={previewExercise.animationClip}
                />
              )}

              {/* Muscle map: the pills' dots tie each name to its fill on the figure */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <MuscleZoom
                  name={previewExercise.name}
                  primary={previewExercise.primaryMuscles}
                  secondary={previewExercise.secondaryMuscles}
                  className="mx-auto h-36 w-48 sm:mx-0 sm:h-32 sm:w-44"
                >
                  <ExerciseThumb
                    primary={previewExercise.primaryMuscles}
                    texture
                    secondary={previewExercise.secondaryMuscles}
                    className="size-full"
                  />
                </MuscleZoom>
                <div className="flex flex-wrap gap-1.5">
                  {previewExercise.primaryMuscles.map((tag) => (
                    <span
                      key={tag}
                      className="bg-primary/15 text-primary inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold"
                    >
                      <span className="bg-muscle-primary size-2 rounded-full" aria-hidden="true" />
                      {muscleLabel(tag)}
                    </span>
                  ))}
                  {previewExercise.secondaryMuscles.map((tag) => (
                    <span
                      key={tag}
                      className="bg-surface text-muted-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm"
                    >
                      <span
                        className="bg-muscle-secondary size-2 rounded-full"
                        aria-hidden="true"
                      />
                      {muscleLabel(tag)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-muted-foreground text-sm font-semibold tracking-wider uppercase">
                  {t("cuesLabel")}
                </h3>
                {previewExercise.defaultCues.length === 0 ? (
                  <p className="text-muted-foreground text-base md:text-sm">{t("noCuesPreview")}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {previewExercise.defaultCues.map((cue, idx) => (
                      <li
                        key={`${previewExercise.id}-cue-${idx}`}
                        className="bg-surface rounded-xl border p-3 text-base md:text-sm"
                      >
                        {cue}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {deleteError && <ErrorNotice>{deleteError}</ErrorNotice>}

              {previewExercise.isCustom && (
                <div className="border-t pt-4">
                  {confirmDelete ? (
                    <div className="flex flex-col gap-3">
                      <p className="text-base font-medium md:text-sm">
                        {t("deletePrompt", { name: previewExercise.name })}
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Button
                          id="exercise-preview-confirm-delete"
                          type="button"
                          variant="destructive"
                          className="h-11 rounded-full px-5 text-sm font-semibold lg:h-9"
                          focusableWhenDisabled
                          disabled={deleting}
                          onClick={() => void deleteExercise(previewExercise)}
                        >
                          {deleting ? t("deleting") : t("confirmDelete")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 rounded-full px-5 text-sm font-semibold lg:h-9"
                          disabled={deleting}
                          onClick={() => {
                            focusAfterRender.current = "exercise-preview-delete";
                            setConfirmDelete(false);
                          }}
                        >
                          {t("cancelDelete")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Button
                        type="button"
                        className="h-11 flex-1 gap-1.5 rounded-full px-5 text-sm font-semibold sm:flex-none lg:h-9"
                        onClick={() => openForm(previewExercise)}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                        {t("editAction")}
                      </Button>
                      <Button
                        id="exercise-preview-delete"
                        type="button"
                        variant="outline"
                        className="text-danger border-danger/30 hover:bg-danger/10 h-11 gap-1.5 rounded-full px-4 text-sm font-semibold lg:h-9"
                        onClick={() => {
                          setDeleteError(null);
                          focusAfterRender.current = "exercise-preview-confirm-delete";
                          setConfirmDelete(true);
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        {t("deleteAction")}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Guided 2-Step Exercise Studio Bottom Drawer */}
      <ExerciseForm
        key={formKey}
        open={formOpen}
        onOpenChange={setFormOpen}
        exercise={editing}
        finalFocus={formOpener}
        onSaved={onSaved}
      />
    </m.div>
  );
}
