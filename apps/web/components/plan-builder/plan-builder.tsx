"use client";

import {
  type LoadUnit,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  moveItem,
  uuidv7,
} from "@formfuel/shared";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  GripVertical,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/me-provider";
import { ExerciseCard } from "@/components/plan-builder/exercise-card";
import { ExercisePicker } from "@/components/plan-builder/exercise-picker";
import { SetEditor } from "@/components/plan-builder/set-editor";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import {
  type ApiPlanDetail,
  clearLocalDraft,
  createExerciseDraft,
  duplicateDayDraft,
  type ExerciseOption,
  type PlanDayDraft,
  type PlanDraft,
  type PlanExerciseDraft,
  readLocalDraft,
  toPlanDraft,
  toSavePayload,
  writeLocalDraft,
} from "@/lib/plan-types";
import { cn } from "@/lib/utils";

type SaveState = "saved" | "saving" | "needsTitle" | "error";

const MAX_DAYS = 14;
const MAX_EXERCISES = 40;
const WEEKLY_TARGETS = Array.from(
  { length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 },
  (_, i) => MIN_WEEKLY_TARGET + i,
);

/** Phone bottom sheet for editing sets, using native showModal() for focus trap & restoration. */
function MobileSetsSheet({
  exercise,
  unit,
  onChange,
  onClose,
}: {
  exercise: PlanExerciseDraft;
  unit: LoadUnit;
  onChange: (next: PlanExerciseDraft) => void;
  onClose: () => void;
}) {
  const t = useTranslations("PlanBuilder");
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  // Mount-only: open the modal once and restore focus when unmounted.
  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    if (window.matchMedia("(min-width: 768px)").matches) return;
    if (dialog && !dialog.open) dialog.showModal();
    closeRef.current?.focus();
    return () => {
      if (dialog?.open) dialog.close();
      previousFocus?.focus();
    };
  }, []);

  // Close automatically when rotating or resizing to tablet/desktop where inline SetEditor renders.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    if (mq.matches) {
      onClose();
      return;
    }
    const onMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) onClose();
    };
    mq.addEventListener("change", onMediaChange);
    return () => mq.removeEventListener("change", onMediaChange);
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="mobile-sets-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-full max-w-none items-end justify-center border-0 bg-transparent p-0 text-inherit backdrop:bg-black/60 md:hidden"
    >
      <button
        type="button"
        aria-label={t("closeSetsSheet")}
        className="fixed inset-0 cursor-default"
        tabIndex={-1}
        onClick={onClose}
      />
      <div className="bg-surface relative z-10 flex max-h-[85dvh] w-full flex-col gap-4 overflow-y-auto rounded-t-2xl border-t p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <h2 id="mobile-sets-title" className="truncate text-lg font-semibold">
            {exercise.exercise.name}
          </h2>
          <Button
            ref={closeRef}
            type="button"
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            aria-label={t("closeSetsSheet")}
            onClick={onClose}
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>
        <SetEditor
          sets={exercise.sets}
          unit={unit}
          onChange={(nextSets) => onChange({ ...exercise, sets: nextSets })}
        />
      </div>
    </dialog>
  );
}

/** Responsive coach plan builder with serialized autosave, keyboard + drag reorder, and phone sets sheet. */
export function PlanBuilder({ planId }: { planId: string }) {
  const t = useTranslations("PlanBuilder");
  const { state: meState } = useMe();
  const unit = meState.kind === "ready" ? meState.me.unitPreference : "kg";

  const [loadState, setLoadState] = useState<"loading" | "ready" | "notFound" | "failed">(
    "loading",
  );
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [exercises, setExercises] = useState<ExerciseOption[]>([]);
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mobileSetsExerciseId, setMobileSetsExerciseId] = useState<string | null>(null);
  const closeMobileSets = useCallback(() => setMobileSetsExerciseId(null), []);

  const dragDayIndex = useRef<number | null>(null);
  const dragExerciseIndex = useRef<number | null>(null);
  const [dragOverDayIndex, setDragOverDayIndex] = useState<number | null>(null);

  const draftRef = useRef<PlanDraft | null>(null);
  const dayServerIds = useRef<Map<string, string>>(new Map());
  const dirtySeq = useRef(0);
  const inFlight = useRef(false);
  const saveRequested = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushSave = useCallback(async () => {
    if (inFlight.current) {
      saveRequested.current = true;
      return;
    }

    inFlight.current = true;
    try {
      do {
        saveRequested.current = false;
        const current = draftRef.current;
        if (!current) break;

        const seq = dirtySeq.current;
        const snapshot: PlanDraft = {
          ...current,
          days: current.days.map((day) => {
            const knownServerId = dayServerIds.current.get(day.clientId) ?? day.serverId;
            return knownServerId ? { ...day, serverId: knownServerId } : day;
          }),
        };

        const hasValidTitles =
          snapshot.title.trim().length > 0 && snapshot.days.every((d) => d.title.trim().length > 0);
        if (!hasValidTitles) {
          if (seq === dirtySeq.current) setSaveState("needsTitle");
          continue;
        }

        setSaveState("saving");
        try {
          const res = await api.plans[":id"].$put({
            param: { id: planId },
            json: toSavePayload(snapshot),
          });
          if (!res.ok) {
            if (seq === dirtySeq.current) setSaveState("error");
          } else {
            const saved = (await res.json()) as ApiPlanDetail;
            snapshot.days.forEach((day, idx) => {
              const serverDay = saved.days[idx];
              if (serverDay) dayServerIds.current.set(day.clientId, serverDay.id);
            });

            const syncedLatest = draftRef.current
              ? {
                  ...draftRef.current,
                  updatedAt: saved.updatedAt,
                  days: draftRef.current.days.map((day) => {
                    const assigned = dayServerIds.current.get(day.clientId);
                    return assigned ? { ...day, serverId: assigned } : day;
                  }),
                }
              : null;
            if (syncedLatest) {
              draftRef.current = syncedLatest;
              setDraft(syncedLatest);
            }

            if (seq === dirtySeq.current) {
              clearLocalDraft(planId);
              setSaveState("saved");
            }
          }
        } catch {
          if (seq === dirtySeq.current) setSaveState("error");
        }
      } while (saveRequested.current);
    } finally {
      inFlight.current = false;
    }
  }, [planId]);

  useEffect(() => {
    if (loadState !== "loading") return;
    let active = true;
    void Promise.all([
      api.plans[":id"].$get({ param: { id: planId } }),
      api.exercises.$get({ query: {} }),
    ])
      .then(async ([planRes, exRes]) => {
        if (!active) return;
        if (planRes.status === 404) {
          setLoadState("notFound");
          return;
        }
        if (!planRes.ok || !exRes.ok) {
          setLoadState("failed");
          return;
        }
        const serverPlan = (await planRes.json()) as ApiPlanDetail;
        const exData = (await exRes.json()) as { exercises: ExerciseOption[] };
        if (!active) return;
        setExercises(exData.exercises);

        const local = readLocalDraft(planId);
        const useLocal = local !== null && local.updatedAt >= serverPlan.updatedAt;
        if (local && !useLocal) clearLocalDraft(planId);

        const initial = useLocal ? local : toPlanDraft(serverPlan);
        dayServerIds.current = new Map(
          initial.days.filter((d) => d.serverId).map((d) => [d.clientId, d.serverId!]),
        );
        draftRef.current = initial;
        setDraft(initial);
        setActiveDayId(initial.days[0]?.clientId ?? null);
        setLoadState("ready");

        if (useLocal) {
          ++dirtySeq.current;
          void flushSave();
        } else {
          setSaveState("saved");
        }
      })
      .catch(() => {
        if (active) setLoadState("failed");
      });
    return () => {
      active = false;
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [flushSave, loadState, planId]);

  function retryLoad() {
    setLoadState("loading");
  }

  function mutateDraft(updater: (prev: PlanDraft) => PlanDraft) {
    const prev = draftRef.current;
    if (!prev) return;
    const next = updater(prev);
    draftRef.current = next;
    setDraft(next);
    writeLocalDraft(planId, next);
    ++dirtySeq.current;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void flushSave();
    }, 600);
  }

  if (loadState === "loading") return <LoadingState rows={3} />;
  if (loadState === "notFound") {
    return (
      <div className="flex flex-col items-start gap-4 py-8">
        <h1 className="text-2xl font-semibold">{t("notFoundTitle")}</h1>
        <p className="text-muted-foreground">{t("notFoundBody")}</p>
        <Link
          href="/coach/plans"
          className={buttonVariants({ variant: "outline", className: "h-11" })}
        >
          {t("backToPlans")}
        </Link>
      </div>
    );
  }
  if (loadState === "failed" || !draft) {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={retryLoad}
      />
    );
  }

  const activeDay = draft.days.find((d) => d.clientId === activeDayId) ?? draft.days[0] ?? null;
  const activeDayIndex = activeDay
    ? draft.days.findIndex((d) => d.clientId === activeDay.clientId)
    : -1;
  const mobileSetsExercise =
    activeDay?.exercises.find((e) => e.id === mobileSetsExerciseId) ?? null;

  function addDay() {
    if (!draft || draft.days.length >= MAX_DAYS) return;
    const newDay: PlanDayDraft = {
      clientId: uuidv7(),
      title: t("defaultDayTitle", { number: draft.days.length + 1 }),
      description: "",
      exercises: [],
    };
    mutateDraft((prev) => ({ ...prev, days: [...prev.days, newDay] }));
    setActiveDayId(newDay.clientId);
  }

  function duplicateDay(index: number) {
    if (!draft || draft.days.length >= MAX_DAYS) return;
    const source = draft.days[index];
    if (!source) return;
    const copy = duplicateDayDraft(source, t("copyTitle", { title: source.title }).slice(0, 120));
    mutateDraft((prev) => {
      const nextDays = [...prev.days];
      nextDays.splice(index + 1, 0, copy);
      return { ...prev, days: nextDays };
    });
    setActiveDayId(copy.clientId);
  }

  function moveDay(fromIndex: number, toIndex: number) {
    mutateDraft((prev) => ({ ...prev, days: moveItem(prev.days, fromIndex, toIndex) }));
  }

  function removeDay(index: number) {
    const removed = draft?.days[index];
    if (!removed) return;
    mutateDraft((prev) => ({ ...prev, days: prev.days.filter((_, idx) => idx !== index) }));
    if (activeDay?.clientId === removed.clientId) {
      const fallback = draft?.days[index - 1] ?? draft?.days[index + 1] ?? null;
      setActiveDayId(fallback?.clientId ?? null);
    }
  }

  function updateActiveDay(updater: (day: PlanDayDraft) => PlanDayDraft) {
    if (!activeDay) return;
    const targetId = activeDay.clientId;
    mutateDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => (d.clientId === targetId ? updater(d) : d)),
    }));
  }

  function addExercise(option: ExerciseOption) {
    if (!activeDay || activeDay.exercises.length >= MAX_EXERCISES) return;
    const entry = createExerciseDraft(option);
    updateActiveDay((day) => ({ ...day, exercises: [...day.exercises, entry] }));
  }

  function updateExercise(exerciseId: string, next: PlanExerciseDraft) {
    updateActiveDay((day) => ({
      ...day,
      exercises: day.exercises.map((ex) => (ex.id === exerciseId ? next : ex)),
    }));
  }

  function moveExercise(fromIndex: number, toIndex: number) {
    updateActiveDay((day) => ({
      ...day,
      exercises: moveItem(day.exercises, fromIndex, toIndex),
    }));
  }

  function removeExercise(exerciseId: string) {
    updateActiveDay((day) => ({
      ...day,
      exercises: day.exercises.filter((ex) => ex.id !== exerciseId),
    }));
    if (mobileSetsExerciseId === exerciseId) setMobileSetsExerciseId(null);
  }

  const planTitleMissing = draft.title.trim().length === 0;
  const activeDayTitleMissing = activeDay !== null && activeDay.title.trim().length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Top bar: back link + autosave status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/coach/plans"
          className={buttonVariants({ variant: "ghost", className: "h-11 gap-2 px-2" })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("backToPlans")}
        </Link>

        <div className="flex items-center gap-2">
          <output
            className={cn(
              "text-sm",
              saveState === "needsTitle" || saveState === "error"
                ? "text-danger font-medium"
                : "text-muted-foreground",
            )}
          >
            {saveState === "saving"
              ? t("statusSaving")
              : saveState === "needsTitle"
                ? t("statusNeedsTitle")
                : saveState === "error"
                  ? t("statusError")
                  : t("statusSaved")}
          </output>
          {saveState === "error" && (
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5 lg:h-9"
              onClick={() => {
                ++dirtySeq.current;
                void flushSave();
              }}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              {t("retrySave")}
            </Button>
          )}
        </div>
      </div>

      {/* Plan metadata */}
      <section
        aria-label={t("planDetailsSection")}
        className="bg-card grid gap-4 rounded-xl border p-4 md:grid-cols-2 lg:grid-cols-[1fr_1fr_11rem]"
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="plan-title">{t("planTitleLabel")}</Label>
          <Input
            id="plan-title"
            type="text"
            maxLength={120}
            required
            aria-invalid={planTitleMissing || undefined}
            placeholder={t("planTitlePlaceholder")}
            className="h-11 text-base font-medium lg:h-10"
            value={draft.title}
            onChange={(event) => mutateDraft((prev) => ({ ...prev, title: event.target.value }))}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="plan-description">{t("planDescriptionLabel")}</Label>
          <Input
            id="plan-description"
            type="text"
            maxLength={500}
            placeholder={t("planDescriptionPlaceholder")}
            className="h-11 text-base lg:h-10 lg:text-sm"
            value={draft.description}
            onChange={(event) =>
              mutateDraft((prev) => ({ ...prev, description: event.target.value }))
            }
          />
        </div>

        <div className="flex flex-col gap-1.5 md:col-span-2 lg:col-span-1">
          <Label htmlFor="plan-weekly-target">{t("weeklyTargetLabel")}</Label>
          <select
            id="plan-weekly-target"
            value={draft.weeklyTarget ?? ""}
            onChange={(event) => {
              const raw = event.target.value;
              mutateDraft((prev) => ({
                ...prev,
                weeklyTarget: raw ? Number.parseInt(raw, 10) : null,
              }));
            }}
            className="border-input bg-background focus-visible:ring-ring h-11 rounded-md border px-2.5 text-base outline-none focus-visible:ring-3 lg:h-10 lg:text-sm"
          >
            <option value="">{t("weeklyTargetNone")}</option>
            {WEEKLY_TARGETS.map((count) => (
              <option key={count} value={count}>
                {t("weeklyTargetOption", { count })}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Main workspace: days rail + active day editor */}
      <div className="grid gap-6 md:grid-cols-[14rem_1fr] lg:grid-cols-[17rem_1fr]">
        {/* Days list */}
        <aside aria-label={t("daysSection")} className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t("daysHeading")}</h2>
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-1.5 lg:h-9"
              disabled={draft.days.length >= MAX_DAYS}
              onClick={addDay}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("addDay")}
            </Button>
          </div>

          {draft.days.length === 0 ? (
            <div className="bg-card rounded-xl border p-4 text-sm">
              <p className="text-muted-foreground">{t("noDays")}</p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {draft.days.map((day, index) => {
                const selected = activeDay?.clientId === day.clientId;
                return (
                  <li key={day.clientId}>
                    <div
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragOverDayIndex(index);
                      }}
                      onDragLeave={() => setDragOverDayIndex(null)}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDragOverDayIndex(null);
                        if (dragDayIndex.current !== null && dragDayIndex.current !== index) {
                          moveDay(dragDayIndex.current, index);
                        }
                        dragDayIndex.current = null;
                      }}
                      className={cn(
                        "bg-card flex flex-col gap-2 rounded-xl border p-2.5 transition-colors",
                        selected && "border-primary bg-surface-raised/60",
                        dragOverDayIndex === index && "border-primary",
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          draggable
                          onDragStart={() => {
                            dragDayIndex.current = index;
                          }}
                          onDragEnd={() => {
                            dragDayIndex.current = null;
                            setDragOverDayIndex(null);
                          }}
                          className="text-muted-foreground hidden cursor-grab md:inline-flex"
                          aria-hidden="true"
                        >
                          <GripVertical className="size-4" />
                        </span>
                        <button
                          type="button"
                          aria-current={selected ? "true" : undefined}
                          onClick={() => setActiveDayId(day.clientId)}
                          className="focus-visible:ring-ring flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center rounded-md px-1.5 text-left outline-none focus-visible:ring-3 lg:min-h-9"
                        >
                          <span className="w-full truncate text-sm font-medium">
                            {day.title || t("untitledDay")}
                          </span>
                          <span className="text-muted-foreground text-sm">
                            {t("exerciseCount", { count: day.exercises.length })}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center justify-end gap-1 border-t pt-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-8"
                          focusableWhenDisabled
                          disabled={index === 0}
                          aria-label={t("moveDayUp", { title: day.title })}
                          onClick={() => moveDay(index, index - 1)}
                        >
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-8"
                          focusableWhenDisabled
                          disabled={index === draft.days.length - 1}
                          aria-label={t("moveDayDown", { title: day.title })}
                          onClick={() => moveDay(index, index + 1)}
                        >
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-8"
                          disabled={draft.days.length >= MAX_DAYS}
                          aria-label={t("duplicateDay", { title: day.title })}
                          onClick={() => duplicateDay(index)}
                        >
                          <Copy className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 lg:size-8"
                          aria-label={t("deleteDay", { title: day.title })}
                          onClick={() => removeDay(index)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Active day editor */}
        <section aria-label={t("dayEditorSection")} className="flex min-w-0 flex-col gap-4">
          {!activeDay ? (
            <div className="bg-card flex flex-col items-start gap-3 rounded-xl border p-6">
              <h2 className="text-lg font-semibold">{t("emptyDayTitle")}</h2>
              <p className="text-muted-foreground text-sm">{t("emptyDayBody")}</p>
              <Button type="button" className="h-11 gap-1.5" onClick={addDay}>
                <Plus className="size-4" aria-hidden="true" />
                {t("addFirstDay")}
              </Button>
            </div>
          ) : (
            <>
              <div className="bg-card grid gap-4 rounded-xl border p-4 lg:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`day-title-${activeDay.clientId}`}>{t("dayTitleLabel")}</Label>
                  <Input
                    id={`day-title-${activeDay.clientId}`}
                    type="text"
                    maxLength={120}
                    required
                    aria-invalid={activeDayTitleMissing || undefined}
                    placeholder={t("dayTitlePlaceholder")}
                    className="h-11 text-base font-medium lg:h-10"
                    value={activeDay.title}
                    onChange={(event) =>
                      updateActiveDay((day) => ({ ...day, title: event.target.value }))
                    }
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`day-desc-${activeDay.clientId}`}>
                    {t("dayDescriptionLabel")}
                  </Label>
                  <Input
                    id={`day-desc-${activeDay.clientId}`}
                    type="text"
                    maxLength={500}
                    placeholder={t("dayDescriptionPlaceholder")}
                    className="h-11 text-base lg:h-10 lg:text-sm"
                    value={activeDay.description}
                    onChange={(event) =>
                      updateActiveDay((day) => ({ ...day, description: event.target.value }))
                    }
                  />
                </div>
              </div>

              {activeDay.exercises.length === 0 ? (
                <div className="bg-card flex flex-col items-start gap-3 rounded-xl border p-6">
                  <p className="text-muted-foreground text-sm">{t("noExercises")}</p>
                  <Button
                    type="button"
                    className="h-11 gap-1.5"
                    onClick={() => setPickerOpen(true)}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    {t("addExercise")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {activeDay.exercises.map((item, idx) => (
                    <ExerciseCard
                      key={item.id}
                      item={item}
                      index={idx}
                      total={activeDay.exercises.length}
                      unit={unit}
                      onChange={(next) => updateExercise(item.id, next)}
                      onMove={moveExercise}
                      onRemove={() => removeExercise(item.id)}
                      onOpenMobileSets={() => setMobileSetsExerciseId(item.id)}
                      onDragStart={(from) => {
                        dragExerciseIndex.current = from;
                      }}
                      onDragEnd={() => {
                        dragExerciseIndex.current = null;
                      }}
                      onDropOn={(to) => {
                        if (
                          dragExerciseIndex.current !== null &&
                          dragExerciseIndex.current !== to
                        ) {
                          moveExercise(dragExerciseIndex.current, to);
                        }
                        dragExerciseIndex.current = null;
                      }}
                    />
                  ))}
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 w-full gap-1.5 md:w-auto"
                      disabled={activeDay.exercises.length >= MAX_EXERCISES}
                      onClick={() => setPickerOpen(true)}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      {t("addExercise")}
                    </Button>
                  </div>
                </div>
              )}

              {activeDayIndex >= 0 && (
                <p className="sr-only" aria-live="polite">
                  {t("editingDayStatus", { title: activeDay.title })}
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {/* Exercise picker dialog */}
      {pickerOpen && (
        <ExercisePicker
          exercises={exercises}
          onSelect={addExercise}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {/* Phone sets bottom sheet */}
      {mobileSetsExercise && (
        <MobileSetsSheet
          exercise={mobileSetsExercise}
          unit={unit}
          onChange={(next) => updateExercise(mobileSetsExercise.id, next)}
          onClose={closeMobileSets}
        />
      )}
    </div>
  );
}
