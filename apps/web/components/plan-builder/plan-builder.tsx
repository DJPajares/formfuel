"use client";

import {
  DESCRIPTION_MAX,
  estimateDayMinutes,
  isMuscle,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  hardSetCount,
  lightestMuscleGroup,
  MUSCLE_GROUP_OF,
  moveItem,
  sectionForCategory,
  sectionInsertIndex,
  setsCoverOneWeek,
  toLocalDateString,
  uuidv7,
  weeklySetsByMuscleGroup,
} from "@formfuel/shared";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  LayoutTemplate,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { useCallback, useEffect, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { fitBlockSettings } from "@/components/plan-builder/block-settings";
import { DayStrip } from "@/components/plan-builder/day-strip";
import {
  focusSoon,
  MAX_EXERCISES,
  newExerciseEntry,
  SessionEditor,
  UNDO_TOAST_MS,
  withCategory,
} from "@/components/plan-builder/session-editor";
import {
  type WeekSuggestion,
  WeekOverview,
  WeekStrip,
} from "@/components/plan-builder/week-overview";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import {
  type ApiPlanDetail,
  clearLocalDraft,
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

/** A day's estimated length in minutes (PRD §8.1). */
function durationOf(day: PlanDayDraft): number {
  return estimateDayMinutes(
    day.exercises.map((e) => ({
      restSeconds: e.restSeconds,
      supersetGroup: e.supersetGroup,
      sets: e.sets,
    })),
  );
}

/** Weekly target pills: off, then 1 to 7 sessions. */
const TARGET_PILL =
  "h-11 min-w-11 rounded-full px-3 text-sm font-semibold text-muted-foreground hover:text-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground lg:h-8 lg:min-w-9";

/** Title fields edited in place: they look like text until hovered or focused. */
const GHOST_INPUT =
  "-ml-2 border-transparent bg-transparent px-2 shadow-none hover:bg-surface-raised focus-visible:bg-surface-raised dark:bg-transparent dark:hover:bg-surface-raised";

type SaveState = "saved" | "saving" | "needsTitle" | "error";
type CopyState =
  | { kind: "idle" }
  | { kind: "copying" }
  | { kind: "failed" }
  | { kind: "needsTitle" }
  | { kind: "savedTemplate"; templateId: string };

const MAX_DAYS = 14;
const WEEKLY_TARGETS = Array.from(
  { length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 },
  (_, i) => MIN_WEEKLY_TARGET + i,
);

export function PlanBuilder({ planId }: { planId: string }) {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  const router = useRouter();
  const { state: meState } = useMe();
  const unit = meState.kind === "ready" ? meState.me.unitPreference : "kg";
  // A client's calendar isn't edited here: each of its sessions has its own page (PRD §8.3).
  const back = { href: "/coach/plans", label: t("backToPlans") };

  const [loadState, setLoadState] = useState<"loading" | "ready" | "notFound" | "failed">(
    "loading",
  );
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [isTemplate, setIsTemplate] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>({ kind: "idle" });
  const [exercises, setExercises] = useState<ExerciseOption[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [activeDayId, setActiveDayId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [weekSheetOpen, setWeekSheetOpen] = useState(false);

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
      api.exercises.$get({ query: { recent: "1" } }),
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
        const exData = (await exRes.json()) as { exercises: ExerciseOption[]; recentIds: string[] };
        if (!active) return;
        setExercises(exData.exercises);
        setRecentIds(exData.recentIds);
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
    if (!removed || !draft) return;
    mutateDraft((prev) => ({
      ...prev,
      days: prev.days.filter((d) => d.clientId !== removed.clientId),
    }));
    if (activeDay?.clientId === removed.clientId) {
      const fallback = draft.days[index - 1] ?? draft.days[index + 1] ?? null;
      setActiveDayId(fallback?.clientId ?? null);
    }
    // The delete button is gone: move focus to the day now shown, or the add-day button.
    focusSoon('[data-day-strip] [aria-current="true"], [data-day-strip] [data-add-day]');
    toast(t("toastDayDeleted", { title: removed.title || t("untitledDay") }), {
      duration: UNDO_TOAST_MS,
      action: {
        label: t("undo"),
        // Put back only the removed day, so edits made since are kept.
        onClick: () => {
          mutateDraft((prev) => {
            if (prev.days.some((d) => d.clientId === removed.clientId)) return prev;
            const nextDays = [...prev.days];
            nextDays.splice(Math.min(index, nextDays.length), 0, removed);
            return { ...prev, days: nextDays };
          });
          setActiveDayId(removed.clientId);
        },
      },
    });
  }

  function updateActiveDay(updater: (day: PlanDayDraft) => PlanDayDraft) {
    if (!activeDay) return;
    const targetId = activeDay.clientId;
    mutateDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => (d.clientId === targetId ? updater(d) : d)),
    }));
  }

  /** Changes one day's exercises: the shared session editor's edits, and undo. */
  function updateDayExercises(
    dayKey: string,
    updater: (exercises: PlanExerciseDraft[]) => PlanExerciseDraft[],
  ) {
    // An undo from another day's toast shows that day again.
    if (dayKey !== activeDayId) setActiveDayId(dayKey);
    mutateDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.clientId === dayKey ? { ...d, exercises: updater(d.exercises) } : d,
      ),
    }));
  }

  /** The week panel's suggestion: adds the exercise to the open day. */
  function addSuggested(option: ExerciseOption) {
    if (!activeDay || activeDay.exercises.length >= MAX_EXERCISES) return;
    const entry = newExerciseEntry(option);
    // Into its section, like the picker's adds, not after the cool-down.
    updateDayExercises(activeDay.clientId, (list) => {
      const at = sectionInsertIndex(
        withCategory(list),
        entry.section ?? sectionForCategory(entry.exercise.category),
      );
      return [...list.slice(0, at), entry, ...list.slice(at)];
    });
    toast(t("toastAdded", { name: option.name }));
  }

  const planTitleMissing = draft.title.trim().length === 0;
  const activeDayTitleMissing = activeDay !== null && activeDay.title.trim().length === 0;

  const weekSets = weeklySetsByMuscleGroup(
    draft.days.map((day) => ({
      exercises: day.exercises.map((e) => ({
        category: e.exercise.category,
        primaryMuscles: e.exercise.primaryMuscles,
        secondaryMuscles: e.exercise.secondaryMuscles,
        sets: e.sets,
      })),
    })),
    draft.weeklyTarget,
  );
  const sessions = draft.days.map((d) => ({
    id: d.clientId,
    title: d.title,
    minutes: durationOf(d),
  }));

  const coversWeek = setsCoverOneWeek(draft.days.length, draft.weeklyTarget);

  // One suggestion for the lightest group: a library strength exercise for it that the open day lacks.
  let suggestion: WeekSuggestion | null = null;
  const planHasExercises = draft.days.some((d) => d.exercises.length > 0);
  const lightest = lightestMuscleGroup(weekSets);
  // Only for weekly numbers: whole-plan totals aren't judged against the weekly band.
  if (coversWeek && lightest && activeDay && planHasExercises) {
    const inDay = new Set(activeDay.exercises.map((e) => e.exerciseId));
    const candidates = exercises.filter(
      (ex) =>
        !ex.isCustom &&
        ex.category === "strength" &&
        !inDay.has(ex.id) &&
        ex.primaryMuscles.some((m) => isMuscle(m) && MUSCLE_GROUP_OF[m] === lightest),
    );
    const pick = candidates.find((ex) => ex.category === "strength") ?? candidates[0];
    if (pick) {
      suggestion = {
        group: lightest,
        exerciseName: pick.name,
        dayTitle: activeDay.title || t("untitledDay"),
        onAdd: () => addSuggested(pick),
      };
    }
  }

  const hardSets = activeDay ? hardSetCount(activeDay.exercises) : 0;
  const overviewHeading = coversWeek ? t("weekHeading") : t("planHeading");

  const weekOverview = (
    <WeekOverview
      sets={weekSets}
      weeklyTarget={draft.weeklyTarget}
      coversWeek={coversWeek}
      sessions={sessions}
      suggestion={suggestion}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Plan title, autosave status and template action */}
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <Link
          href={back.href}
          aria-label={back.label}
          className={buttonVariants({ variant: "ghost", size: "icon", className: "mt-1 size-11" })}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="flex min-w-0 flex-1 basis-72 flex-col gap-0.5">
          <Label htmlFor="plan-title" className="sr-only">
            {t("planTitleLabel")}
          </Label>
          <Input
            id="plan-title"
            type="text"
            maxLength={120}
            required
            aria-invalid={planTitleMissing || undefined}
            placeholder={t("planTitlePlaceholder")}
            className={cn(GHOST_INPUT, "h-12 text-2xl font-bold tracking-tight md:text-3xl")}
            value={draft.title}
            onChange={(event) => mutateDraft((prev) => ({ ...prev, title: event.target.value }))}
          />
          <Label htmlFor="plan-description" className="sr-only">
            {t("planDescriptionLabel")}
          </Label>
          <Textarea
            id="plan-description"
            rows={2}
            maxLength={DESCRIPTION_MAX}
            placeholder={t("planDescriptionPlaceholder")}
            className={cn(
              GHOST_INPUT,
              "text-muted-foreground min-h-9 resize-none py-1.5 text-base md:text-sm",
            )}
            value={draft.description}
            onChange={(event) =>
              mutateDraft((prev) => ({ ...prev, description: event.target.value }))
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 md:mt-1.5">
          <output
            className={cn(
              "flex items-center gap-2 px-1 text-sm",
              saveState === "needsTitle" || saveState === "error"
                ? "text-danger font-medium"
                : "text-muted-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                saveState === "saving" && "bg-primary motion-safe:animate-pulse",
                saveState === "saved" && "bg-success",
                (saveState === "needsTitle" || saveState === "error") && "bg-danger",
              )}
            />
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
          {
            <Button
              type="button"
              variant={isTemplate ? "default" : "outline"}
              className="h-11 gap-1.5 rounded-xl lg:h-10"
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
          }
        </div>
      </div>

      {/* Template status and copy result */}
      {(isTemplate || copyState.kind !== "idle") && copyState.kind !== "copying" && (
        <div className="bg-card flex flex-col gap-1.5 rounded-2xl border p-4 md:flex-row md:flex-wrap md:items-center md:gap-3">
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

      {/* The rotation: weekly target and the days in order */}
      <section aria-labelledby="rotation-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-2.5">
            <Repeat className="text-primary size-5 shrink-0" aria-hidden="true" />
            <h2 id="rotation-heading" className="text-base font-bold">
              {t("rotationHeading")}
            </h2>
            <p className="text-muted-foreground hidden text-sm sm:block">{t("rotationHint")}</p>
          </div>
          {
            <div className="bg-card flex max-w-full overflow-hidden rounded-full border">
              <ScrollShadow
                orientation="horizontal"
                size={24}
                className="flex min-w-0 items-center gap-1 p-1"
              >
                <span
                  id="weekly-target-label"
                  className="text-muted-foreground shrink-0 pr-1 pl-2.5 text-sm"
                >
                  {t("weeklyTargetAim")}
                </span>
                <ToggleGroup
                  aria-labelledby="weekly-target-label"
                  value={[draft.weeklyTarget === null ? "off" : String(draft.weeklyTarget)]}
                  onValueChange={(value: string[]) => {
                    const next = value[0];
                    if (next === undefined) return;
                    mutateDraft((prev) => {
                      const weeklyTarget = next === "off" ? null : Number(next);
                      return {
                        ...prev,
                        weeklyTarget,
                        block: fitBlockSettings(prev.block, weeklyTarget),
                      };
                    });
                  }}
                  spacing={1}
                  className="flex"
                >
                  <ToggleGroupItem value="off" className={TARGET_PILL}>
                    {t("weeklyTargetOff")}
                  </ToggleGroupItem>
                  {WEEKLY_TARGETS.map((count) => (
                    <ToggleGroupItem
                      key={count}
                      value={String(count)}
                      aria-label={t("weeklyTargetOption", { count })}
                      className={TARGET_PILL}
                    >
                      {count}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="text-muted-foreground shrink-0 pr-2.5 pl-1 text-sm">
                  {t("weeklyTargetPerWeek")}
                </span>
              </ScrollShadow>
            </div>
          }
        </div>
        <DayStrip
          days={draft.days}
          activeId={activeDay?.clientId ?? null}
          canAdd={draft.days.length < MAX_DAYS}
          onSelect={setActiveDayId}
          onAdd={addDay}
          onMove={moveDay}
        />
      </section>

      {!activeDay ? (
        <div className="bg-card flex flex-col items-start gap-3 rounded-3xl border p-6">
          <h2 className="text-lg font-semibold">{t("emptyDayTitle")}</h2>
          <p className="text-muted-foreground text-sm">{t("emptyDayBody")}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="h-11 gap-1.5" onClick={addDay}>
              <Plus className="size-4" aria-hidden="true" />
              {t("addFirstDay")}
            </Button>
            <Link
              href="/coach/plans"
              className={buttonVariants({ variant: "outline", className: "h-11" })}
            >
              {t("startFromTemplate")}
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-6 2xl:grid-cols-[minmax(0,1fr)_20rem]">
          <section
            aria-label={t("dayEditorSection")}
            className="flex min-w-0 flex-col gap-4 md:bg-card/50 md:rounded-3xl md:border md:p-5"
          >
            {/* Day header */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span
                aria-hidden="true"
                className="text-primary text-4xl leading-none font-semibold tracking-tighter tabular-nums md:text-5xl"
              >
                {t("dayNumber", {
                  number: format.number(activeDayIndex + 1, { minimumIntegerDigits: 2 }),
                })}
              </span>
              <div className="flex min-w-0 flex-1 basis-56 flex-col">
                <Label htmlFor={`day-title-${activeDay.clientId}`} className="sr-only">
                  {t("dayTitleLabel")}
                </Label>
                <Input
                  id={`day-title-${activeDay.clientId}`}
                  type="text"
                  maxLength={120}
                  required
                  aria-invalid={activeDayTitleMissing || undefined}
                  placeholder={t("dayTitlePlaceholder")}
                  className={cn(GHOST_INPUT, "h-10 text-xl font-bold md:text-2xl")}
                  value={activeDay.title}
                  onChange={(event) =>
                    updateActiveDay((day) => ({ ...day, title: event.target.value }))
                  }
                />
                <Label htmlFor={`day-desc-${activeDay.clientId}`} className="sr-only">
                  {t("dayDescriptionLabel")}
                </Label>
                <Textarea
                  id={`day-desc-${activeDay.clientId}`}
                  rows={2}
                  maxLength={DESCRIPTION_MAX}
                  placeholder={t("dayDescriptionPlaceholder")}
                  className={cn(
                    GHOST_INPUT,
                    "text-muted-foreground min-h-8 resize-none py-1 text-base md:text-sm",
                  )}
                  value={activeDay.description}
                  onChange={(event) =>
                    updateActiveDay((day) => ({ ...day, description: event.target.value }))
                  }
                />
                <p className="text-muted-foreground text-sm">
                  {t("dayStats", {
                    exercises: activeDay.exercises.length,
                    sets: hardSets,
                    minutes: durationOf(activeDay),
                  })}
                </p>
              </div>
              <div className="flex items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 lg:size-9"
                  focusableWhenDisabled
                  disabled={activeDayIndex <= 0}
                  aria-label={t("moveDayUp", { title: activeDay.title })}
                  onClick={() => moveDay(activeDayIndex, activeDayIndex - 1)}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 lg:size-9"
                  focusableWhenDisabled
                  disabled={activeDayIndex >= draft.days.length - 1}
                  aria-label={t("moveDayDown", { title: activeDay.title })}
                  onClick={() => moveDay(activeDayIndex, activeDayIndex + 1)}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 lg:size-9"
                  disabled={draft.days.length >= MAX_DAYS}
                  aria-label={t("duplicateDay", { title: activeDay.title })}
                  onClick={() => duplicateDay(activeDayIndex)}
                >
                  <Copy className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="hover:text-danger size-11 lg:size-9"
                  aria-label={t("deleteDay", { title: activeDay.title })}
                  onClick={() => removeDay(activeDayIndex)}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <div className="2xl:hidden">
              <WeekStrip
                sets={weekSets}
                empty={!planHasExercises}
                coversWeek={coversWeek}
                onOpen={() => setWeekSheetOpen(true)}
              />
            </div>

            <SessionEditor
              key={activeDay.clientId}
              sessionKey={activeDay.clientId}
              exercises={activeDay.exercises}
              options={exercises}
              recentIds={recentIds}
              unit={unit}
              sessionTitle={activeDay.title.trim() || t("untitledDay")}
              update={updateDayExercises}
              onExerciseCreated={(option) => setExercises((prev) => [...prev, option])}
            />

            {activeDayIndex >= 0 && (
              <p className="sr-only" aria-live="polite">
                {t("editingDayStatus", { title: activeDay.title })}
              </p>
            )}
          </section>

          <aside aria-label={overviewHeading} className="sticky top-(--page-fade) hidden 2xl:block">
            {weekOverview}
          </aside>
        </div>
      )}

      {/* Phone and tablet: week overview sheet */}
      <Sheet open={weekSheetOpen} onOpenChange={setWeekSheetOpen}>
        <SheetContent
          side="bottom"
          desktop="right"
          closeLabel={t("closeWeekSheet")}
          scrollable
          className="bg-surface max-h-[88dvh] gap-4 rounded-t-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:rounded-none md:pb-6 2xl:hidden"
        >
          <SheetTitle className="sr-only">{overviewHeading}</SheetTitle>
          {weekOverview}
        </SheetContent>
      </Sheet>
    </div>
  );
}
