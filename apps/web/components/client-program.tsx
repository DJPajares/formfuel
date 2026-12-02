"use client";

import {
  blockDayCounts,
  blockFits,
  DEFAULT_BLOCK_WEEKS,
  type IsoWeekday,
  MAX_BLOCK_SESSIONS,
  MAX_BLOCK_WEEKS,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
  type PlanFrequency,
  type ScheduleMode,
  suggestedWeekdays,
  toLocalDateString,
} from "@formfuel/shared";
import { Minus, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ScheduleModePicker } from "@/components/schedule-mode-picker";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { WeekdayPicker } from "@/components/weekday-picker";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

interface BlockSettings {
  frequency: PlanFrequency;
  weeklyTarget: number | null;
  weeklyTargetMax: number | null;
  suggestedWeekdays: number[];
}

interface Block extends BlockSettings {
  id: string;
  planTitle: string;
  dayCount: number;
  scheduleMode: ScheduleMode;
  status: "ended" | "current" | "queued";
  start: string | null;
  end: string | null;
  estimated: boolean;
  lengthWeeks: number | null;
  lengthSessions: number | null;
  completedSessions: number;
}

interface PlanOption extends BlockSettings {
  id: string;
  title: string;
  dayCount: number;
}

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; trainingDays: number | null; blocks: Block[]; plans: PlanOption[] };

/** Ended blocks shown before "show all". */
const RECENT_ENDED = 2;
const DEFAULT_BLOCK_SESSIONS = 12;
const TRAINING_DAYS = Array.from(
  { length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 },
  (_, i) => MIN_WEEKLY_TARGET + i,
);

async function fetchProgram(clientId: string): Promise<Load> {
  try {
    const [programRes, plansRes] = await Promise.all([
      api.clients[":clientId"].program.$get({
        param: { clientId },
        query: { date: toLocalDateString() },
      }),
      api.plans.$get(),
    ]);
    if (!programRes.ok || !plansRes.ok) return { kind: "failed" };
    const [program, { plans }] = await Promise.all([programRes.json(), plansRes.json()]);
    return {
      kind: "ready",
      trainingDays: program.trainingDaysPerWeek,
      blocks: program.blocks,
      plans,
    };
  } catch {
    return { kind: "failed" };
  }
}

/** The weekdays a calendar block starts with: the plan's suggestion, or the spread for its days. */
function startingWeekdays(plan: BlockSettings & { dayCount: number }): IsoWeekday[] {
  const own = plan.suggestedWeekdays.filter((d): d is IsoWeekday => d >= 1 && d <= 7);
  return own.length > 0 ? own : suggestedWeekdays(plan.weeklyTarget ?? Math.max(1, plan.dayCount));
}

/**
 * A client's program (PRD §8.5): ended, current and queued blocks on a timeline, the days a week
 * they can train for the fit check, and adding, extending or removing blocks.
 */
export function ClientProgram({
  clientId,
  self = false,
  onChanged,
}: {
  clientId: string;
  self?: boolean;
  /** Called after the program changes the current block. */
  onChanged: () => void;
}) {
  const t = useTranslations("ClientProgram");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const activeClientRef = useRef(clientId);
  useEffect(() => {
    activeClientRef.current = clientId;
  }, [clientId]);

  useEffect(() => {
    let active = true;
    void fetchProgram(clientId).then((next) => {
      if (active) setLoad(next);
    });
    return () => {
      active = false;
    };
  }, [clientId]);

  // Silently refresh blocks & plans when returning from editing a plan.
  useRevalidateOnReturn(() => {
    const reqClientId = clientId;
    void fetchProgram(reqClientId).then((next) => {
      if (activeClientRef.current === reqClientId && next.kind === "ready") {
        setLoad(next);
      }
    });
  }, load.kind === "ready");

  if (load.kind === "loading") return <LoadingState rows={2} />;
  if (load.kind === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => {
          setLoad({ kind: "loading" });
          void fetchProgram(clientId).then(setLoad);
        }}
      />
    );
  }

  async function refresh() {
    const next = await fetchProgram(clientId);
    if (next.kind === "ready") setLoad(next);
  }

  const { blocks, trainingDays, plans } = load;
  const ended = blocks.filter((b) => b.status === "ended");
  const hiddenEnded = showAll ? 0 : Math.max(0, ended.length - RECENT_ENDED);
  const visible = blocks.slice(hiddenEnded);
  const current = blocks.find((b) => b.status === "current") ?? null;

  return (
    <section aria-labelledby="client-program" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h3 id="client-program" className="text-base font-semibold">
            {t("heading")}
          </h3>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {t(self ? "introSelf" : "intro")}
          </p>
        </div>
        <Button
          type="button"
          className="h-11 rounded-xl lg:h-9"
          onClick={() => setAdding(true)}
          disabled={plans.length === 0}
          focusableWhenDisabled
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addBlock")}
        </Button>
      </div>

      <TrainingDays
        clientId={clientId}
        self={self}
        value={trainingDays}
        onSaved={(next) => setLoad({ ...load, trainingDays: next })}
      />

      {blocks.length === 0 ? (
        <p className="text-muted-foreground text-base md:text-sm">
          {t(self ? "emptySelf" : "empty")}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {hiddenEnded > 0 && (
            <li>
              <Button
                type="button"
                variant="ghost"
                className="h-11 rounded-xl lg:h-9"
                onClick={() => setShowAll(true)}
              >
                {t("showEarlier", { count: hiddenEnded })}
              </Button>
            </li>
          )}
          {visible.map((block) => (
            <BlockCard
              key={block.id}
              clientId={clientId}
              block={block}
              trainingDays={trainingDays}
              queueWaits={
                block.status === "current" &&
                block.end === null &&
                blocks.some((b) => b.status === "queued")
              }
              onChanged={async () => {
                await refresh();
                onChanged();
              }}
            />
          ))}
        </ol>
      )}

      <AddBlockSheet
        open={adding}
        clientId={clientId}
        self={self}
        plans={plans}
        trainingDays={trainingDays}
        current={current}
        onClose={() => setAdding(false)}
        onAdded={async () => {
          setAdding(false);
          await refresh();
          onChanged();
        }}
      />
    </section>
  );
}

/** The days a week the client can train (PRD §8.5), for the fit check. */
function TrainingDays({
  clientId,
  self,
  value,
  onSaved,
}: {
  clientId: string;
  self: boolean;
  value: number | null;
  onSaved: (next: number | null) => void;
}) {
  const t = useTranslations("ClientProgram");
  const labelId = useId();
  const [saving, setSaving] = useState(false);
  const items = [
    { value: "none", label: t("trainingDaysUnset") },
    ...TRAINING_DAYS.map((n) => ({
      value: String(n),
      label: t("trainingDaysOption", { count: n }),
    })),
  ];

  async function save(next: number | null) {
    setSaving(true);
    try {
      const res = await api.clients[":clientId"]["training-days"].$put({
        param: { clientId },
        json: { trainingDaysPerWeek: next },
      });
      if (!res.ok) throw new Error(String(res.status));
      onSaved((await res.json()).trainingDaysPerWeek);
    } catch {
      toast.error(t("trainingDaysFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label id={labelId}>{t(self ? "trainingDaysLabelSelf" : "trainingDaysLabel")}</Label>
      <Select
        items={items}
        value={value === null ? "none" : String(value)}
        onValueChange={(next) => void save(next === "none" || next === null ? null : Number(next))}
        disabled={saving}
      >
        <SelectTrigger
          aria-labelledby={labelId}
          aria-describedby={`${labelId}-hint`}
          className="h-11 w-full md:max-w-xs lg:h-9"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p id={`${labelId}-hint`} className="text-muted-foreground text-sm">
        {t("trainingDaysHint")}
      </p>
    </div>
  );
}

function useDaysAWeek() {
  const t = useTranslations("ClientProgram");
  return (settings: BlockSettings) => {
    const counts = blockDayCounts(settings);
    if (counts.length === 0) return t("daysUnset");
    if (counts.length === 1) return t("daysStrict", { count: counts[0]! });
    return t("daysFlexible", { min: counts[0]!, max: counts.at(-1)! });
  };
}

function BlockCard({
  clientId,
  block,
  trainingDays,
  queueWaits,
  onChanged,
}: {
  clientId: string;
  block: Block;
  trainingDays: number | null;
  /** The current block has no end while blocks are queued after it. */
  queueWaits: boolean;
  onChanged: () => Promise<void>;
}) {
  const t = useTranslations("ClientProgram");
  const format = useFormatter();
  const daysAWeek = useDaysAWeek();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const short = (date: string) =>
    format.dateTime(utcDate(date), { day: "numeric", month: "short", timeZone: "UTC" });

  const dates =
    block.start === null
      ? t(block.status === "current" ? "datesRunning" : "datesUnknown")
      : block.end === null
        ? t("datesOpen", { start: short(block.start) })
        : t(block.estimated ? "datesEstimated" : "dates", {
            start: short(block.start),
            end: short(block.end),
          });
  const length =
    block.lengthSessions !== null
      ? t("lengthSessions", { count: block.lengthSessions })
      : block.lengthWeeks !== null
        ? t("lengthWeeks", { count: block.lengthWeeks })
        : t("lengthOpen");
  const fits = blockFits(block, trainingDays);

  async function remove() {
    setBusy(true);
    try {
      const res = await api.clients[":clientId"].program.blocks[":blockId"].$delete({
        param: { clientId, blockId: block.id },
      });
      if (!res.ok) throw new Error(String(res.status));
      toast(t("removed", { title: block.planTitle }));
      await onChanged();
    } catch {
      toast.error(t("changeFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-3 rounded-2xl border p-4",
        block.status === "current"
          ? "border-primary bg-primary/5"
          : block.status === "ended"
            ? "border-dashed bg-transparent"
            : "bg-surface",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="truncate text-base font-semibold">{block.planTitle}</p>
          <p className="text-muted-foreground text-sm tabular-nums">{dates}</p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
            block.status === "current"
              ? "bg-primary text-primary-foreground"
              : block.status === "queued"
                ? "bg-surface-raised text-foreground"
                : "text-muted-foreground",
          )}
        >
          {t(`status_${block.status}`)}
        </span>
      </div>
      <p className="text-muted-foreground text-sm">
        {[
          length,
          daysAWeek(block),
          t(block.scheduleMode === "calendar" ? "modeCalendar" : "modeRotation"),
        ].join(" · ")}
      </p>
      {block.status === "current" && block.lengthSessions !== null && (
        <p className="text-sm tabular-nums">
          {t("sessionsDone", { done: block.completedSessions, count: block.lengthSessions })}
        </p>
      )}
      {queueWaits && <p className="text-warning text-sm">{t("queueWaits")}</p>}
      {block.status !== "ended" && !fits && (
        <p className="text-warning text-sm">{t("noLongerFits", { count: trainingDays ?? 0 })}</p>
      )}
      {block.status !== "ended" &&
        (editing ? (
          <LengthEditor
            clientId={clientId}
            block={block}
            onDone={async (changed) => {
              setEditing(false);
              if (changed) await onChanged();
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl lg:h-9"
              onClick={() => setEditing(true)}
              disabled={busy}
            >
              {t("changeLength")}
            </Button>
            {block.status === "queued" &&
              (confirming ? (
                <>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11 rounded-xl lg:h-9"
                    onClick={() => void remove()}
                    disabled={busy}
                  >
                    {t("removeConfirm")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11 rounded-xl lg:h-9"
                    onClick={() => setConfirming(false)}
                    disabled={busy}
                  >
                    {t("cancel")}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive h-11 rounded-xl lg:h-9"
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                >
                  {t("remove")}
                </Button>
              ))}
          </div>
        ))}
    </li>
  );
}

type LengthUnit = "weeks" | "sessions";

/** Weeks or sessions and a count, with a stepper. */
function LengthFields({
  unit,
  count,
  onUnit,
  onCount,
  disabled,
}: {
  unit: LengthUnit;
  count: number;
  onUnit: (unit: LengthUnit) => void;
  onCount: (count: number) => void;
  disabled: boolean;
}) {
  const t = useTranslations("ClientProgram");
  const labelId = useId();
  const max = unit === "weeks" ? MAX_BLOCK_WEEKS : MAX_BLOCK_SESSIONS;
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-sm font-semibold">
        {t("lengthLabel")}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <ToggleGroup
          aria-labelledby={labelId}
          value={[unit]}
          onValueChange={(next: string[]) => {
            const picked = next[0] as LengthUnit | undefined;
            if (picked) onUnit(picked);
          }}
          disabled={disabled}
          spacing={1}
          className="flex"
        >
          {(["weeks", "sessions"] as const).map((u) => (
            <ToggleGroupItem
              key={u}
              value={u}
              variant="outline"
              className="aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary h-11 rounded-xl px-4 font-semibold lg:h-9"
            >
              {t(u === "weeks" ? "unitWeeks" : "unitSessions")}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <fieldset className="flex items-center gap-2" aria-labelledby={labelId}>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("less")}
            disabled={disabled || count <= 1}
            onClick={() => onCount(Math.max(1, count - 1))}
          >
            <Minus className="size-4" aria-hidden="true" />
          </Button>
          <span
            className="min-w-24 text-center text-base font-semibold tabular-nums"
            aria-live="polite"
          >
            {t(unit === "weeks" ? "lengthWeeks" : "lengthSessions", { count })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-11 rounded-full lg:size-9"
            aria-label={t("more")}
            disabled={disabled || count >= max}
            onClick={() => onCount(Math.min(max, count + 1))}
          >
            <Plus className="size-4" aria-hidden="true" />
          </Button>
        </fieldset>
      </div>
    </div>
  );
}

/** Changing a current or queued block's length, for example extending it a week. */
function LengthEditor({
  clientId,
  block,
  onDone,
}: {
  clientId: string;
  block: Block;
  onDone: (changed: boolean) => Promise<void>;
}) {
  const t = useTranslations("ClientProgram");
  const [unit, setUnit] = useState<LengthUnit>(
    block.lengthSessions !== null ? "sessions" : "weeks",
  );
  const [count, setCount] = useState(
    block.lengthSessions ?? block.lengthWeeks ?? DEFAULT_BLOCK_WEEKS,
  );
  const [state, setState] = useState<"idle" | "saving" | "failed" | "tooShort">("idle");

  async function save() {
    setState("saving");
    try {
      const res = await api.clients[":clientId"].program.blocks[":blockId"].$patch({
        param: { clientId, blockId: block.id },
        json: {
          lengthWeeks: unit === "weeks" ? count : null,
          lengthSessions: unit === "sessions" ? count : null,
          localDate: toLocalDateString(),
        },
      });
      if (res.status === 422) return setState("tooShort");
      if (!res.ok) return setState("failed");
      await onDone(true);
    } catch {
      setState("failed");
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <LengthFields
        unit={unit}
        count={count}
        onUnit={(next) => {
          setUnit(next);
          setCount(next === "weeks" ? DEFAULT_BLOCK_WEEKS : DEFAULT_BLOCK_SESSIONS);
        }}
        onCount={setCount}
        disabled={state === "saving"}
      />
      {state === "failed" && <ErrorNotice>{t("changeFailed")}</ErrorNotice>}
      {state === "tooShort" && <ErrorNotice>{t("tooShort")}</ErrorNotice>}
      <div className="flex gap-2">
        <Button type="submit" className="h-11 rounded-xl lg:h-9" disabled={state === "saving"}>
          {state === "saving" ? t("saving") : t("saveLength")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-xl lg:h-9"
          onClick={() => void onDone(false)}
        >
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}

function AddBlockSheet({
  open,
  clientId,
  self,
  plans,
  trainingDays,
  current,
  onClose,
  onAdded,
}: {
  open: boolean;
  clientId: string;
  self: boolean;
  plans: PlanOption[];
  trainingDays: number | null;
  current: Block | null;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        className={cn(FOOD_SHEET_CLASS, "gap-0 rounded-t-3xl p-0 md:rounded-2xl md:pb-0")}
      >
        {open && (
          <AddBlockBody
            clientId={clientId}
            self={self}
            plans={plans}
            trainingDays={trainingDays}
            current={current}
            onClose={onClose}
            onAdded={onAdded}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Adding a block (PRD §8.5): a plan, its length, when it starts and how it is scheduled. */
function AddBlockBody({
  clientId,
  self,
  plans,
  trainingDays,
  current,
  onClose,
  onAdded,
}: {
  clientId: string;
  self: boolean;
  plans: PlanOption[];
  trainingDays: number | null;
  current: Block | null;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useTranslations("ClientProgram");
  const daysAWeek = useDaysAWeek();
  const planLabel = useId();
  const startLabel = useId();
  const weekdaysLabel = useId();
  const [planId, setPlanId] = useState<string | null>(null);
  const [unit, setUnit] = useState<LengthUnit>("weeks");
  const [count, setCount] = useState(DEFAULT_BLOCK_WEEKS);
  // A current block with no length never ends by itself: the new one can only start next Monday.
  const openEnded = current !== null && current.end === null;
  const [start, setStart] = useState<"after" | "nextMonday">(openEnded ? "nextMonday" : "after");
  const [mode, setMode] = useState<ScheduleMode>("rotation");
  const [weekdays, setWeekdays] = useState<IsoWeekday[]>([]);
  const [state, setState] = useState<"idle" | "saving" | "failed" | "full" | "conflict">("idle");

  const plan = plans.find((p) => p.id === planId) ?? null;
  const fits = plan === null || blockFits(plan, trainingDays);
  const counts = plan ? blockDayCounts(plan) : [];
  const weekdaysOff =
    plan !== null && mode === "calendar" && counts.length > 0 && !counts.includes(weekdays.length);
  const items = plans.map((p) => ({ value: p.id, label: p.title }));

  async function submit() {
    if (!plan || !fits) return;
    setState("saving");
    try {
      const res = await api.clients[":clientId"].program.blocks.$post({
        param: { clientId },
        json: {
          planId: plan.id,
          start,
          lengthWeeks: unit === "weeks" ? count : null,
          lengthSessions: unit === "sessions" ? count : null,
          scheduleMode: mode,
          weekdays: mode === "calendar" ? weekdays : [],
          localDate: toLocalDateString(),
        },
      });
      if (res.status === 409) {
        const body = (await res.json()) as { error?: { code?: string } };
        return setState(body.error?.code === "program_full" ? "full" : "conflict");
      }
      if (!res.ok) return setState("failed");
      const { status } = await res.json();
      toast(t(status === "current" ? "addedNow" : "addedQueued", { title: plan.title }));
      await onAdded();
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
        <SheetTitle className="text-xl font-extrabold tracking-tight">{t("addTitle")}</SheetTitle>
        <SheetDescription className="text-sm leading-relaxed">
          {t(self ? "addBodySelf" : "addBody")}
        </SheetDescription>
      </SheetHeader>

      <ScrollShadow className="flex min-h-0 flex-col gap-5 px-5 pb-4">
        <div className="flex flex-col gap-1.5">
          <Label id={planLabel}>{t("planLabel")}</Label>
          <Select
            items={items}
            value={planId}
            onValueChange={(next) => {
              setPlanId(next);
              const picked = plans.find((p) => p.id === next);
              if (picked) {
                setWeekdays(startingWeekdays(picked));
                // Strict blocks are planned in weeks, flexible ones in sessions (PRD §8.5).
                const flexible = picked.frequency === "flexible";
                setUnit(flexible ? "sessions" : "weeks");
                setCount(flexible ? DEFAULT_BLOCK_SESSIONS : DEFAULT_BLOCK_WEEKS);
              }
              setState("idle");
            }}
          >
            <SelectTrigger aria-labelledby={planLabel} className="h-11 w-full lg:h-9">
              <SelectValue placeholder={t("planPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {plans.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {plan && (
            <p className="text-muted-foreground text-sm">
              {[t("dayCount", { count: plan.dayCount }), daysAWeek(plan)].join(" · ")}
            </p>
          )}
          {plan && !fits && (
            <ErrorNotice>
              {t(self ? "unfitSelf" : "unfit", {
                need: plan.weeklyTarget ?? 0,
                count: trainingDays ?? 0,
              })}
            </ErrorNotice>
          )}
          {plan && trainingDays === null && plan.weeklyTarget !== null && (
            <p className="text-muted-foreground text-sm">
              {t(self ? "noTrainingDaysSelf" : "noTrainingDays")}
            </p>
          )}
        </div>

        <LengthFields
          unit={unit}
          count={count}
          onUnit={(next) => {
            setUnit(next);
            setCount(next === "weeks" ? DEFAULT_BLOCK_WEEKS : DEFAULT_BLOCK_SESSIONS);
          }}
          onCount={setCount}
          disabled={state === "saving"}
        />

        {current && (
          <div className="flex flex-col gap-2">
            <span id={startLabel} className="text-sm font-semibold">
              {t("startLabel")}
            </span>
            <ToggleGroup
              aria-labelledby={startLabel}
              value={[start]}
              onValueChange={(next: string[]) => {
                const picked = next[0] as "after" | "nextMonday" | undefined;
                if (picked) setStart(picked);
              }}
              disabled={state === "saving"}
              className="w-full"
            >
              {(["after", "nextMonday"] as const).map((option) => (
                <ToggleGroupItem
                  key={option}
                  value={option}
                  variant="outline"
                  disabled={option === "after" && openEnded}
                  className="aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-primary h-11 flex-1 rounded-xl font-semibold lg:h-10"
                >
                  {t(option === "after" ? "startAfter" : "startNextMonday")}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="text-muted-foreground text-sm leading-relaxed" aria-live="polite">
              {openEnded
                ? t("startOpenEnded", { title: current.planTitle })
                : start === "nextMonday"
                  ? t("startNextMondayHint", { title: current.planTitle })
                  : t("startAfterHint")}
            </p>
          </div>
        )}

        <ScheduleModePicker value={mode} onChange={setMode} disabled={state === "saving"} />
        {mode === "calendar" && (
          <div className="flex flex-col gap-2">
            <span id={weekdaysLabel} className="text-sm font-semibold">
              {t("weekdaysLabel")}
            </span>
            <WeekdayPicker
              labelledBy={weekdaysLabel}
              value={weekdays}
              onChange={setWeekdays}
              disabled={state === "saving"}
            />
            <p
              className={cn(
                "text-sm leading-relaxed",
                weekdaysOff ? "text-warning" : "text-muted-foreground",
              )}
              aria-live="polite"
            >
              {weekdaysOff && plan
                ? t("weekdaysOff", { count: weekdays.length, days: daysAWeek(plan) })
                : t("weekdaysHint")}
            </p>
          </div>
        )}
      </ScrollShadow>

      <SheetFooter className="gap-2.5 border-t px-5 pt-4">
        {state === "failed" && <ErrorNotice>{t("addFailed")}</ErrorNotice>}
        {state === "full" && <ErrorNotice>{t("programFull")}</ErrorNotice>}
        {state === "conflict" && <ErrorNotice>{t("conflict")}</ErrorNotice>}
        <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-xl md:h-10"
            onClick={onClose}
          >
            {t("cancel")}
          </Button>
          <Button
            type="button"
            className="h-12 rounded-xl px-5 text-base font-semibold md:h-10 md:text-sm"
            focusableWhenDisabled
            disabled={
              !plan || !fits || state === "saving" || (mode === "calendar" && weekdays.length === 0)
            }
            onClick={() => void submit()}
          >
            {state === "saving" ? t("adding") : current ? t("addQueued") : t("addNow")}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
