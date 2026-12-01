"use client";

import {
  isLinkedToNext,
  type LoadUnit,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  moveExerciseTo,
  moveItem,
  normalizeSupersetGroups,
  setSupersetLink,
  stepExercise,
  toLocalDateString,
  uuidv7,
} from "@formfuel/shared";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  CopyPlus,
  GripVertical,
  LayoutTemplate,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
  Unlink2,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { ExerciseCard } from "@/components/plan-builder/exercise-card";
import { ExercisePicker } from "@/components/plan-builder/exercise-picker";
import { SetEditor } from "@/components/plan-builder/set-editor";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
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
type CopyState =
  | { kind: "idle" }
  | { kind: "copying" }
  | { kind: "failed" }
  | { kind: "needsTitle" }
  | { kind: "savedTemplate"; templateId: string };

/**
 * For each exercise in a superset: its superset letter, its tag within it (A1, A2...) and whether
 * it starts the superset. Null for an exercise that is not in a superset.
 */
function supersetSlotsOf(exercises: readonly PlanExerciseDraft[]) {
  let ordinal = -1;
  let position = 0;
  return exercises.map((item, index) => {
    if (item.supersetGroup === null) return null;
    const first = exercises[index - 1]?.supersetGroup !== item.supersetGroup;
    if (first) {
      ordinal++;
      position = 0;
    }
    position++;
    const letter = supersetLetter(ordinal);
    return { first, letter, tag: `${letter}${position}` };
  });
}

/** Superset A, B, C... in day order, so coaches and clients can refer to them. */
function supersetLetter(ordinal: number): string {
  const letter = String.fromCharCode(65 + (ordinal % 26));
  return ordinal < 26 ? letter : `${letter}${Math.floor(ordinal / 26) + 1}`;
}

const MAX_DAYS = 14;
const MAX_EXERCISES = 40;
const WEEKLY_TARGETS = Array.from(
  { length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 },
  (_, i) => MIN_WEEKLY_TARGET + i,
);

/** Phone bottom sheet for editing sets. Tablet and desktop edit sets inline instead. */
function MobileSetsSheet({
  open,
  exercise,
  unit,
  onChange,
  onClose,
}: {
  open: boolean;
  exercise: PlanExerciseDraft | null;
  unit: LoadUnit;
  onChange: (next: PlanExerciseDraft) => void;
  onClose: () => void;
}) {
  const t = useTranslations("PlanBuilder");

  // Close automatically when rotating or resizing to tablet/desktop where inline SetEditor renders.
  useEffect(() => {
    if (!open) return;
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
  }, [open, onClose]);

  return (
    <Sheet open={open && exercise !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        closeLabel={t("closeSetsSheet")}
        className="bg-surface max-h-[85dvh] gap-4 rounded-t-2xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:hidden"
      >
        {exercise && (
          <>
            <SheetTitle className="truncate pr-12 text-lg font-semibold">
              {exercise.exercise.name}
            </SheetTitle>
            <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
              <SetEditor
                sets={exercise.sets}
                unit={unit}
                onChange={(nextSets) => onChange({ ...exercise, sets: nextSets })}
              />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Responsive coach plan builder with serialized autosave, keyboard + drag reorder, and phone sets sheet. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function PlanBuilder({ planId }: { planId: string }) {
  const t = useTranslations("PlanBuilder");
  const router = useRouter();
  const { state: meState } = useMe();
  const unit = meState.kind === "ready" ? meState.me.unitPreference : "kg";
  // Opened from a client's detail ("Edit plan"): back goes there, not to the plan list.
  const fromClient = useSearchParams().get("client");
  const back =
    fromClient && UUID.test(fromClient)
      ? { href: `/coach/clients?client=${fromClient}`, label: t("backToClient") }
      : { href: "/coach/plans", label: t("backToPlans") };

  const [loadState, setLoadState] = useState<"loading" | "ready" | "notFound" | "failed">(
    "loading",
  );
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [isTemplate, setIsTemplate] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>({ kind: "idle" });
  const [exercises, setExercises] = useState<ExerciseOption[]>([]);
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  /** Polite screen-reader message for changes that aren't visible where focus is. */
  const [announcement, setAnnouncement] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mobileSetsExerciseId, setMobileSetsExerciseId] = useState<string | null>(null);
  const [mobileSetsOpen, setMobileSetsOpen] = useState(false);
  const weeklyTargetItems: { value: number | null; label: string }[] = [
    { value: null, label: t("weeklyTargetNone") },
    ...WEEKLY_TARGETS.map((count) => ({ value: count, label: t("weeklyTargetOption", { count }) })),
  ];
  const closeMobileSets = useCallback(() => setMobileSetsOpen(false), []);

  const dragDayIndex = useRef<number | null>(null);
  const dragExerciseIndex = useRef<number | null>(null);
  const [dragOverDayIndex, setDragOverDayIndex] = useState<number | null>(null);

  const draftRef = useRef<PlanDraft | null>(null);
  const dayServerIds = useRef<Map<string, string>>(new Map());
  const dirtySeq = useRef(0);
  /** The latest edit the server has confirmed. */
  const savedSeq = useRef(0);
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
            // The coach's today: a changed weekly target counts from this week (PRD §18).
            json: { ...toSavePayload(snapshot), localDate: toLocalDateString() },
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
              savedSeq.current = seq;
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
        setIsTemplate(serverPlan.isTemplate);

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
          savedSeq.current = dirtySeq.current;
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

  /** Saves pending edits now. True once the server has every edit. */
  async function saveNow(): Promise<boolean> {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    for (let attempt = 0; attempt < 50; attempt++) {
      await flushSave();
      if (!inFlight.current) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return savedSeq.current === dirtySeq.current;
  }

  /** Save as template, or create a plan from this template (PRD §6.1). The copy is independent. */
  async function copyPlan(asTemplate: boolean) {
    setCopyState({ kind: "copying" });
    try {
      if (!(await saveNow())) {
        const current = draftRef.current;
        const missingPlanTitle = current?.title.trim().length === 0;
        const missingDayTitle = current?.days.some((d) => d.title.trim().length === 0) ?? false;
        if (missingPlanTitle) document.getElementById("plan-title")?.focus();
        return setCopyState({
          kind: missingPlanTitle || missingDayTitle ? "needsTitle" : "failed",
        });
      }
      const res = await api.plans[":id"].copy.$post({
        param: { id: planId },
        json: { asTemplate },
      });
      if (!res.ok) return setCopyState({ kind: "failed" });
      const copy = (await res.json()) as { id: string };
      if (asTemplate) return setCopyState({ kind: "savedTemplate", templateId: copy.id });
      router.push(`/coach/plans/${copy.id}`);
    } catch {
      setCopyState({ kind: "failed" });
    }
  }

  function mutateDraft(updater: (prev: PlanDraft) => PlanDraft) {
    const prev = draftRef.current;
    if (!prev) return;
    const next = updater(prev);
    // A copy result describes the plan as it was; it goes stale once the plan changes.
    setCopyState((state) => (state.kind === "copying" ? state : { kind: "idle" }));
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
          href={back.href}
          className={buttonVariants({ variant: "outline", className: "h-11" })}
        >
          {back.label}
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

  /** Move buttons: one step, never splitting a superset (see `stepExercise`). */
  function stepActiveExercise(index: number, direction: -1 | 1) {
    const item = activeDay?.exercises[index];
    let next: PlanExerciseDraft[] = [];
    // Compute from the latest day, so two quick presses both apply.
    updateActiveDay((day) => {
      next = stepExercise(day.exercises, index, direction);
      return { ...day, exercises: next };
    });
    if (!item) return;
    const position = next.findIndex((ex) => ex.id === item.id);
    const name = item.exercise.name;
    setAnnouncement(
      position === index
        ? t("announceLeftSuperset", { name })
        : t("announceMoved", { name, position: position + 1 }),
    );
  }

  /** Drag and drop: joins a superset when dropped inside one (see `moveExerciseTo`). */
  function dropExercise(fromIndex: number, toIndex: number) {
    updateActiveDay((day) => ({
      ...day,
      exercises: moveExerciseTo(day.exercises, fromIndex, toIndex),
    }));
  }

  function linkExercise(index: number, linked: boolean) {
    const name = activeDay?.exercises[index]?.exercise.name ?? "";
    const next = activeDay?.exercises[index + 1]?.exercise.name ?? "";
    updateActiveDay((day) => ({
      ...day,
      exercises: setSupersetLink(day.exercises, index, linked),
    }));
    setAnnouncement(
      linked ? t("announceLinked", { name, next }) : t("announceUnlinked", { name, next }),
    );
  }

  function removeExercise(exerciseId: string) {
    updateActiveDay((day) => ({
      ...day,
      exercises: normalizeSupersetGroups(day.exercises.filter((ex) => ex.id !== exerciseId)),
    }));
    if (mobileSetsExerciseId === exerciseId) setMobileSetsOpen(false);
  }

  const supersetSlots = activeDay ? supersetSlotsOf(activeDay.exercises) : [];
  const planTitleMissing = draft.title.trim().length === 0;
  const activeDayTitleMissing = activeDay !== null && activeDay.title.trim().length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Top bar: back link + autosave status */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={back.href}
          className={buttonVariants({ variant: "ghost", className: "h-11 gap-2 px-2" })}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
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
          <Button
            type="button"
            variant={isTemplate ? "default" : "outline"}
            className="h-11 gap-1.5 lg:h-9"
            focusableWhenDisabled
            disabled={copyState.kind === "copying"}
            onClick={() => void copyPlan(!isTemplate)}
          >
            {isTemplate ? (
              <CopyPlus className="size-4" aria-hidden="true" />
            ) : (
              <LayoutTemplate className="size-4" aria-hidden="true" />
            )}
            {copyState.kind === "copying"
              ? isTemplate
                ? t("creatingFromTemplate")
                : t("savingAsTemplate")
              : isTemplate
                ? t("createFromTemplate")
                : t("saveAsTemplate")}
          </Button>
        </div>
      </div>

      {/* Template status and copy result */}
      <div>
        {(isTemplate || copyState.kind !== "idle") && copyState.kind !== "copying" && (
          <div className="bg-card flex flex-col gap-1.5 rounded-xl border p-4 md:flex-row md:flex-wrap md:items-center md:gap-3">
            {isTemplate && (
              <span className="border-primary/40 bg-primary/10 text-primary inline-flex items-center gap-1.5 self-start rounded-md border px-2 py-0.5 text-sm font-medium md:self-auto">
                <LayoutTemplate className="size-4" aria-hidden="true" />
                {t("templateBadge")}
              </span>
            )}
            {copyState.kind === "failed" || copyState.kind === "needsTitle" ? (
              <ErrorNotice>
                {copyState.kind === "failed" ? t("copyFailed") : t("copyNeedsTitle")}
              </ErrorNotice>
            ) : (
              <output className="text-muted-foreground text-sm">
                {copyState.kind === "savedTemplate" ? t("savedAsTemplate") : t("templateHint")}
              </output>
            )}
            {copyState.kind === "savedTemplate" && (
              <Link
                href={`/coach/plans/${copyState.templateId}`}
                className={buttonVariants({
                  variant: "outline",
                  className: "h-11 self-start md:self-auto lg:h-9",
                })}
              >
                {t("openTemplate")}
              </Link>
            )}
          </div>
        )}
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
          <Select
            items={weeklyTargetItems}
            value={draft.weeklyTarget}
            onValueChange={(weeklyTarget) => mutateDraft((prev) => ({ ...prev, weeklyTarget }))}
          >
            <SelectTrigger
              id="plan-weekly-target"
              className="data-placeholder:text-foreground w-full lg:h-10"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {weeklyTargetItems.map((item) => (
                <SelectItem key={item.value ?? "none"} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
                        <Button
                          type="button"
                          variant="ghost"
                          aria-current={selected ? "true" : undefined}
                          onClick={() => setActiveDayId(day.clientId)}
                          className="h-auto min-h-11 min-w-0 flex-1 flex-col items-start justify-center gap-0 rounded-md px-1.5 text-left font-normal whitespace-normal lg:min-h-9"
                        >
                          <span className="w-full truncate text-sm font-medium">
                            {day.title || t("untitledDay")}
                          </span>
                          <span className="text-muted-foreground text-sm">
                            {t("exerciseCount", { count: day.exercises.length })}
                          </span>
                        </Button>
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
                <div className="flex flex-col">
                  {activeDay.exercises.map((item, idx) => {
                    const exercisesInDay = activeDay.exercises;
                    const next = exercisesInDay[idx + 1];
                    const linked = isLinkedToNext(exercisesInDay, idx);
                    const slot = supersetSlots[idx] ?? null;
                    // One flat list keyed by exercise, so reordering and linking keep focus.
                    return (
                      <div
                        key={item.id}
                        className={cn(
                          "flex flex-col gap-2",
                          slot && "border-primary border-l-4 pl-2 md:pl-3",
                          slot?.first && "rounded-tl-xl",
                          slot && !linked && "rounded-bl-xl",
                          // Members of one superset touch, so the border reads as one bracket.
                          linked ? "pb-3" : "mb-3",
                        )}
                      >
                        {slot?.first && (
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-1">
                            <p className="text-primary text-sm font-semibold">
                              {t("supersetLabel", { letter: slot.letter })}
                            </p>
                            <p className="text-muted-foreground text-sm">{t("supersetHint")}</p>
                          </div>
                        )}
                        <ExerciseCard
                          item={item}
                          supersetTag={slot?.tag ?? null}
                          index={idx}
                          total={exercisesInDay.length}
                          unit={unit}
                          restMode={slot === null ? "set" : linked ? "none" : "round"}
                          onChange={(nextItem) => updateExercise(item.id, nextItem)}
                          onMove={(from, to) => stepActiveExercise(from, to > from ? 1 : -1)}
                          onRemove={() => removeExercise(item.id)}
                          onOpenMobileSets={() => {
                            setMobileSetsExerciseId(item.id);
                            setMobileSetsOpen(true);
                          }}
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
                              dropExercise(dragExerciseIndex.current, to);
                            }
                            dragExerciseIndex.current = null;
                          }}
                        />
                        {next && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="text-muted-foreground h-11 gap-1.5 self-center lg:h-9"
                            aria-label={
                              linked
                                ? t("unlinkSupersetLabel", {
                                    name: item.exercise.name,
                                    next: next.exercise.name,
                                  })
                                : t("linkSupersetLabel", {
                                    name: item.exercise.name,
                                    next: next.exercise.name,
                                  })
                            }
                            onClick={() => linkExercise(idx, !linked)}
                          >
                            {linked ? (
                              <Unlink2 className="size-4" aria-hidden="true" />
                            ) : (
                              <Link2 className="size-4" aria-hidden="true" />
                            )}
                            {linked ? t("unlinkSuperset") : t("linkSuperset")}
                          </Button>
                        )}
                      </div>
                    );
                  })}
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
              <p className="sr-only" aria-live="polite">
                {announcement}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Exercise picker dialog */}
      <ExercisePicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        exercises={exercises}
        onSelect={addExercise}
      />

      {/* Phone sets bottom sheet */}
      <MobileSetsSheet
        open={mobileSetsOpen}
        exercise={mobileSetsExercise}
        unit={unit}
        onChange={(next) => updateExercise(next.id, next)}
        onClose={closeMobileSets}
      />
    </div>
  );
}
