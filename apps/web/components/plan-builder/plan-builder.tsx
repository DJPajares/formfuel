"use client";

import {
  DESCRIPTION_MAX,
  estimateDayMinutes,
  isMuscle,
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
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarPlus,
  Copy,
  Ellipsis,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useCallback, useEffect, useRef, useState } from "react";
import { isSolo, useMe } from "@/components/me-provider";
import { DEFAULT_BLOCK_SETTINGS, fitBlockSettings } from "@/components/plan-builder/block-settings";
import { WorkoutList, WorkoutTabs } from "@/components/plan-builder/workout-nav";
import { SchedulePopover } from "@/components/plan-builder/schedule-popover";
import { AssignSheet, type AssignCandidate } from "@/components/plans/assign-sheet";
import {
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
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

/** Items in the plan and workout menus. */
const MENU_ITEM = "h-11 gap-3 rounded-xl px-3 text-base lg:h-10 lg:text-sm";

/** The small pencil beside an editable title: it only focuses the title's field. */
const PENCIL =
  "text-muted-foreground hover:text-foreground size-11 shrink-0 rounded-xl opacity-70 hover:opacity-100 lg:size-8";

/** Title fields edited in place: they look like text until hovered or focused. */
const GHOST_INPUT =
  "-ml-2 border-transparent bg-transparent px-2 shadow-none hover:bg-surface-raised focus-visible:bg-surface-raised dark:bg-transparent dark:hover:bg-surface-raised";

type SaveState = "saved" | "saving" | "needsTitle" | "error";

const MAX_DAYS = 14;

/** Focuses a field by id on the next frame, after it renders. */
function focusField(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

export function PlanBuilder({ planId }: { planId: string }) {
  const t = useTranslations("PlanBuilder");
  const router = useRouter();
  const { state: meState } = useMe();
  const me = meState.kind === "ready" ? meState.me : null;
  const unit = me ? me.unitPreference : "kg";
  // A client's calendar isn't edited here: each of its sessions has its own page (PRD §8.3).
  const back = { href: "/coach/plans", label: t("backToPlans") };

  const [loadState, setLoadState] = useState<"loading" | "ready" | "notFound" | "failed">(
    "loading",
  );
  const [draft, setDraft] = useState<PlanDraft | null>(null);
  const [busy, setBusy] = useState<"saving" | "copying" | "deleting" | null>(null);
  /** Set by the workout menu's Rename: the menu hands focus to the title as it closes. */
  const renameOnClose = useRef(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignCandidates, setAssignCandidates] = useState<AssignCandidate[] | null>(null);
  /** Descriptions open for editing though empty: the plan's ("plan") and workouts' by key. */
  const [openDescriptions, setOpenDescriptions] = useState<ReadonlySet<string>>(new Set());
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

  /** True when the plan or one of its workouts has no title, so it can't be saved. */
  function titlesMissing(): boolean {
    const current = draftRef.current;
    return (
      current !== null &&
      (current.title.trim().length === 0 || current.days.some((d) => d.title.trim().length === 0))
    );
  }

  /** Saves, then makes an independent copy titled as a copy and opens it (PRD §6.1). */
  async function duplicatePlan() {
    setBusy("copying");
    try {
      if (!(await saveNow())) {
        toast.error(titlesMissing() ? t("duplicateNeedsSave") : t("duplicateFailed"));
        return;
      }
      const title = draftRef.current?.title.trim() ?? "";
      const res = await api.plans[":id"].copy.$post({
        param: { id: planId },
        json: { asTemplate: false, title: t("copyTitle", { title }).slice(0, 120) },
      });
      if (!res.ok) throw new Error("copy");
      const copy = (await res.json()) as { id: string };
      router.push(`/coach/plans/${copy.id}`);
    } catch {
      toast.error(t("duplicateFailed"));
    } finally {
      setBusy(null);
    }
  }

  /** Deletes the plan after the coach confirms, then goes back to the library. */
  async function deletePlan() {
    setBusy("deleting");
    try {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const res = await api.plans[":id"].$delete({ param: { id: planId } });
      if (!res.ok && res.status !== 404) throw new Error("delete");
      clearLocalDraft(planId);
      toast(t("toastPlanDeleted", { title: draftRef.current?.title || t("untitledPlan") }));
      router.push("/coach/plans");
    } catch {
      toast.error(t("deleteFailed"));
      setBusy(null);
      setDeleteOpen(false);
    }
  }

  /** Opens "Add to calendar": whose calendar, from the coach's clients (and themselves in solo). */
  async function openAssign() {
    // The calendar copies the plan as the server has it, so every edit must be saved first.
    setBusy("saving");
    const saved = await saveNow();
    setBusy(null);
    if (!saved) {
      toast.error(titlesMissing() ? t("assignNeedsSave") : t("assignSaveFailed"));
      return;
    }
    setAssignOpen(true);
    if (assignCandidates !== null) return;
    try {
      const res = await api.clients.$get();
      if (!res.ok) throw new Error("clients");
      const { clients } = await res.json();
      const self =
        me && isSolo(me)
          ? [
              {
                id: me.id,
                name: t("youSolo"),
                avatarName: me.displayName,
                isSelf: true,
                current: null,
              },
            ]
          : [];
      setAssignCandidates([
        ...self,
        ...clients.map((c) => ({
          id: c.id,
          name: c.displayName || t("unnamedClient"),
          avatarName: c.displayName,
          isSelf: false,
          current: null,
        })),
      ]);
    } catch {
      setAssignOpen(false);
      toast.error(t("clientsFailed"));
    }
  }

  function openDescription(key: string, fieldId: string) {
    setOpenDescriptions((prev) => new Set(prev).add(key));
    focusField(fieldId);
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
    // The workouts list (desktop) and tabs (phone, tablet) both exist; focus the one shown.
    requestAnimationFrame(() => {
      const shown = [
        ...document.querySelectorAll<HTMLElement>(
          '[data-day-strip] [aria-current="true"], [data-day-strip] [data-add-day]',
        ),
      ].find((el) => el.offsetParent !== null);
      shown?.focus();
    });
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

  const activeDayName = activeDay ? activeDay.title.trim() || t("untitledDay") : "";
  const planDescriptionOpen = draft.description.length > 0 || openDescriptions.has("plan");
  const dayDescriptionId = activeDay ? `day-desc-${activeDay.clientId}` : "";
  const dayTitleId = activeDay ? `day-title-${activeDay.clientId}` : "";
  const dayDescriptionOpen =
    activeDay !== null &&
    (activeDay.description.length > 0 || openDescriptions.has(activeDay.clientId));
  const block = draft.block ?? DEFAULT_BLOCK_SETTINGS;
  const navProps = {
    days: draft.days,
    activeId: activeDay?.clientId ?? null,
    canAdd: draft.days.length < MAX_DAYS,
    onSelect: setActiveDayId,
    onAdd: addDay,
    onMove: moveDay,
  };
  const schedule = (
    <SchedulePopover
      weeklyTarget={draft.weeklyTarget}
      weekdays={block.suggestedWeekdays}
      dayCount={draft.days.length}
      onTargetChange={(weeklyTarget) =>
        mutateDraft((prev) => {
          const fitted = fitBlockSettings(prev.block, weeklyTarget) ?? DEFAULT_BLOCK_SETTINGS;
          // Picked days that no longer match the count go back to the default spread for it.
          const keepDays =
            weeklyTarget !== null && fitted.suggestedWeekdays.length === weeklyTarget;
          return {
            ...prev,
            weeklyTarget,
            block: keepDays ? fitted : { ...fitted, suggestedWeekdays: [] },
          };
        })
      }
      onWeekdaysChange={(suggestedWeekdays) =>
        mutateDraft((prev) => ({
          ...prev,
          block: { ...(prev.block ?? DEFAULT_BLOCK_SETTINGS), suggestedWeekdays },
        }))
      }
    />
  );

  return (
    <div className="flex flex-col gap-5 md:gap-6">
      {/* Plan title, autosave status and the plan's actions */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3">
        <Link
          href={back.href}
          aria-label={back.label}
          className={buttonVariants({ variant: "ghost", size: "icon", className: "size-11" })}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </Link>
        <div className="flex min-w-0 flex-1 basis-md flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-1">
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
              className={cn(
                GHOST_INPUT,
                "field-sizing-content h-11 w-auto max-w-full min-w-32 text-2xl font-extrabold tracking-tight md:text-3xl",
              )}
              value={draft.title}
              onChange={(event) => mutateDraft((prev) => ({ ...prev, title: event.target.value }))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={PENCIL}
              aria-label={t("renamePlan")}
              onClick={() => focusField("plan-title")}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
          </div>
          {planDescriptionOpen && (
            <>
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
                // Stays open while edited, even once emptied, so focus isn't lost.
                onFocus={() => setOpenDescriptions((prev) => new Set(prev).add("plan"))}
                onChange={(event) =>
                  mutateDraft((prev) => ({ ...prev, description: event.target.value }))
                }
              />
            </>
          )}
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {!planDescriptionOpen && (
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground -ml-2 h-11 gap-1.5 px-2 font-normal lg:h-8"
                onClick={() => openDescription("plan", "plan-description")}
              >
                <Plus className="size-4" aria-hidden="true" />
                {t("addPlanDescription")}
              </Button>
            )}
            <output
              className={cn(
                "flex items-center gap-2",
                (saveState === "needsTitle" || saveState === "error") && "text-danger font-medium",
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
                className="h-11 gap-1.5 lg:h-8"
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

        <div className="flex items-center gap-2">
          <Button
            type="button"
            className="h-11 gap-2 rounded-xl px-4 font-semibold"
            disabled={busy !== null}
            onClick={() => void openAssign()}
          >
            <CalendarPlus className="size-4" aria-hidden="true" />
            {t("addToCalendar")}
          </Button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="text-muted-foreground size-11 rounded-xl"
                  aria-label={t("planMenu")}
                />
              }
            >
              <Ellipsis className="size-5" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52 rounded-2xl p-1.5">
              <DropdownMenuItem
                className={MENU_ITEM}
                disabled={busy !== null}
                onClick={() => void duplicatePlan()}
              >
                <Copy aria-hidden="true" />
                {busy === "copying" ? t("duplicating") : t("duplicatePlan")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className={MENU_ITEM}
                disabled={busy !== null}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 aria-hidden="true" />
                {t("deletePlan")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-6">
        {/* Desktop: workouts, schedule and muscles in one column beside the editor */}
        <aside className="hidden flex-col gap-4 lg:flex">
          <WorkoutList {...navProps} />
          {schedule}
          {weekOverview}
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          {/* Phone and tablet: workouts as tabs, then schedule and muscles */}
          <div className="flex flex-col gap-3 lg:hidden">
            <WorkoutTabs {...navProps} />
            <div className="flex flex-col gap-3">
              {schedule}
              <WeekStrip
                sets={weekSets}
                empty={!planHasExercises}
                coversWeek={coversWeek}
                onOpen={() => setWeekSheetOpen(true)}
              />
            </div>
          </div>

          {!activeDay ? (
            <div className="bg-card flex flex-col items-start gap-3 rounded-2xl border p-6">
              <h2 className="text-lg font-semibold">{t("emptyDayTitle")}</h2>
              <p className="text-muted-foreground text-sm">{t("emptyDayBody")}</p>
              <Button type="button" className="h-11 gap-1.5" onClick={addDay}>
                <Plus className="size-4" aria-hidden="true" />
                {t("addFirstDay")}
              </Button>
            </div>
          ) : (
            <section
              aria-label={t("dayEditorSection")}
              className="flex min-w-0 flex-col gap-4 md:bg-card md:rounded-2xl md:border md:p-5"
            >
              {/* Workout header */}
              <div className="flex items-start gap-1">
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex min-w-0 items-center gap-1">
                    <Label htmlFor={dayTitleId} className="sr-only">
                      {t("dayTitleLabel")}
                    </Label>
                    <Input
                      id={dayTitleId}
                      type="text"
                      maxLength={120}
                      required
                      aria-invalid={activeDayTitleMissing || undefined}
                      placeholder={t("dayTitlePlaceholder")}
                      className={cn(
                        GHOST_INPUT,
                        "field-sizing-content h-10 w-auto max-w-full min-w-32 text-xl font-extrabold tracking-tight md:text-2xl",
                      )}
                      value={activeDay.title}
                      onChange={(event) =>
                        updateActiveDay((day) => ({ ...day, title: event.target.value }))
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={PENCIL}
                      aria-label={t("renameWorkout", { title: activeDayName })}
                      onClick={() => focusField(dayTitleId)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  {dayDescriptionOpen && (
                    <>
                      <Label htmlFor={dayDescriptionId} className="sr-only">
                        {t("dayDescriptionLabel")}
                      </Label>
                      <Textarea
                        id={dayDescriptionId}
                        rows={2}
                        maxLength={DESCRIPTION_MAX}
                        placeholder={t("dayDescriptionPlaceholder")}
                        className={cn(
                          GHOST_INPUT,
                          "text-muted-foreground min-h-8 resize-none py-1 text-base md:text-sm",
                        )}
                        value={activeDay.description}
                        onFocus={() =>
                          setOpenDescriptions((prev) => new Set(prev).add(activeDay.clientId))
                        }
                        onChange={(event) =>
                          updateActiveDay((day) => ({ ...day, description: event.target.value }))
                        }
                      />
                    </>
                  )}
                  <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm">
                    <span>
                      {t("dayStats", {
                        exercises: activeDay.exercises.length,
                        sets: hardSets,
                        minutes: durationOf(activeDay),
                      })}
                    </span>
                    {!dayDescriptionOpen && (
                      <Button
                        type="button"
                        variant="link"
                        className="text-muted-foreground hover:text-foreground h-11 px-0 font-normal underline underline-offset-4 lg:h-auto"
                        onClick={() => openDescription(activeDay.clientId, dayDescriptionId)}
                      >
                        {t("addWorkoutNote")}
                      </Button>
                    )}
                  </p>
                </div>
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground size-11 shrink-0 rounded-xl lg:size-9"
                        aria-label={t("workoutMenu", { title: activeDayName })}
                      />
                    }
                  >
                    <Ellipsis className="size-5" aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    className="w-56 rounded-2xl p-1.5"
                    finalFocus={() => {
                      if (!renameOnClose.current) return true;
                      renameOnClose.current = false;
                      return document.getElementById(dayTitleId);
                    }}
                  >
                    <DropdownMenuItem
                      className={MENU_ITEM}
                      onClick={() => {
                        renameOnClose.current = true;
                      }}
                    >
                      <Pencil aria-hidden="true" />
                      {t("renameWorkoutShort")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className={MENU_ITEM}
                      disabled={draft.days.length >= MAX_DAYS}
                      onClick={() => duplicateDay(activeDayIndex)}
                    >
                      <Copy aria-hidden="true" />
                      {t("duplicateWorkout")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className={MENU_ITEM}
                      disabled={activeDayIndex <= 0}
                      onClick={() => moveDay(activeDayIndex, activeDayIndex - 1)}
                    >
                      <ArrowUp aria-hidden="true" />
                      {t("moveWorkoutEarlier")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className={MENU_ITEM}
                      disabled={activeDayIndex >= draft.days.length - 1}
                      onClick={() => moveDay(activeDayIndex, activeDayIndex + 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                      {t("moveWorkoutLater")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      className={MENU_ITEM}
                      onClick={() => removeDay(activeDayIndex)}
                    >
                      <Trash2 aria-hidden="true" />
                      {t("deleteWorkout")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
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
          )}
        </div>
      </div>

      {/* Phone and tablet: muscle overview sheet */}
      <Sheet open={weekSheetOpen} onOpenChange={setWeekSheetOpen}>
        <SheetContent
          side="bottom"
          desktop="right"
          closeLabel={t("closeWeekSheet")}
          scrollable
          className="bg-surface max-h-[88dvh] gap-4 rounded-t-3xl p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:rounded-none md:pb-6 lg:hidden"
        >
          <SheetTitle className="sr-only">{overviewHeading}</SheetTitle>
          {weekOverview}
        </SheetContent>
      </Sheet>

      <AssignSheet
        plan={assignOpen && assignCandidates !== null ? { id: planId, title: draft.title } : null}
        candidates={assignCandidates ?? []}
        onClose={() => setAssignOpen(false)}
      />

      <Dialog open={deleteOpen} onOpenChange={(open) => busy !== "deleting" && setDeleteOpen(open)}>
        <DialogContent className="bg-card gap-4 rounded-2xl p-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {t("deletePlanTitle", { title: draft.title || t("untitledPlan") })}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              {t("deletePlanBody")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="-mx-5 -mb-5 rounded-b-2xl p-4">
            <Button
              type="button"
              variant="ghost"
              className="h-11 lg:h-9"
              disabled={busy === "deleting"}
              onClick={() => setDeleteOpen(false)}
            >
              {t("cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11 lg:h-9"
              disabled={busy === "deleting"}
              onClick={() => void deletePlan()}
            >
              {busy === "deleting" ? t("deleting") : t("deletePlan")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
