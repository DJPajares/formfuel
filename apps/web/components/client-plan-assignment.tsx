"use client";

import { SCHEDULE_WRITE_MAX, type ScheduleMode, toLocalDateString } from "@formfuel/shared";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ClientSchedule } from "@/components/client-schedule";
import { ErrorNotice } from "@/components/error-notice";
import { ScheduleModePicker } from "@/components/schedule-mode-picker";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";

interface PlanOption {
  id: string;
  title: string;
  isTemplate: boolean;
}

interface Overview {
  planId: string;
  /** The library plan the client's copy came from (PRD §8.5). */
  sourcePlanId: string | null;
  planTitle: string;
  scheduleMode: ScheduleMode;
  dayCount: number;
  days: { dayId: string; title: string }[];
  nextUp: { title: string; estimatedMinutes: number } | null;
  week: { completed: number; target: number | null };
  calendar: { entries: { localDate: string; doneDate: string | null }[] } | null;
  block?: { weekdays: number[] };
}

type Removed = { id: string; dayId: string; localDate: string }[];

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; plans: PlanOption[]; assignment: Overview | null };

async function fetchAll(clientId: string): Promise<Load> {
  try {
    const [plansRes, assignmentRes] = await Promise.all([
      api.plans.$get(),
      api.clients[":clientId"].assignment.$get({
        param: { clientId },
        query: { date: toLocalDateString() },
      }),
    ]);
    if (!plansRes.ok || !assignmentRes.ok) return { kind: "failed" };
    const [{ plans }, { assignment }] = await Promise.all([plansRes.json(), assignmentRes.json()]);
    return { kind: "ready", plans, assignment };
  } catch {
    return { kind: "failed" };
  }
}

/** Coach: the client's current plan, its Next up and week, and assigning another plan (PRD §8).
 * `self` is a solo user assigning their own plan (PRD §19), worded for them. */
export function ClientPlanAssignment({
  clientId,
  self = false,
  onAssigned,
}: {
  clientId: string;
  self?: boolean;
  /** Called after a plan is assigned, for views that show its weekly target. */
  onAssigned?: () => Promise<void>;
}) {
  const t = useTranslations("ClientPlan");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [choice, setChoice] = useState<string | null>(null);
  const [modeChoice, setModeChoice] = useState<ScheduleMode | null>(null);
  // Whether the last save changed only the schedule mode, for its confirmation line.
  const [savedModeOnly, setSavedModeOnly] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "failed" | "conflict">(
    "idle",
  );

  const activeClientRef = useRef(clientId);
  useEffect(() => {
    activeClientRef.current = clientId;
  }, [clientId]);

  useEffect(() => {
    let active = true;
    if (load.kind === "loading") {
      void fetchAll(clientId).then((next) => {
        if (active) setLoad(next);
      });
    }
    return () => {
      active = false;
    };
  }, [clientId, load.kind]);

  // Silently refresh plans & assignment when returning from editing a plan.
  useRevalidateOnReturn(() => {
    const reqClientId = clientId;
    void fetchAll(reqClientId).then((next) => {
      if (activeClientRef.current === reqClientId && next.kind === "ready") {
        setLoad(next);
      }
    });
  }, load.kind === "ready");

  if (load.kind === "loading") return <LoadingState rows={1} />;
  if (load.kind === "failed") {
    return (
      <ErrorState
        title={t(self ? "loadFailedTitleSelf" : "loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setLoad({ kind: "loading" })}
      />
    );
  }

  const { plans, assignment } = load;
  // The client follows a copy of a library plan (PRD §8.5). It may not be one of this coach's (a
  // previous coach's plan, or a deleted one): then nothing is selected.
  const currentLibraryId = assignment ? (assignment.sourcePlanId ?? assignment.planId) : null;
  const ownsCurrent = plans.some((plan) => plan.id === currentLibraryId);
  const selected = choice ?? (ownsCurrent ? currentLibraryId : null);
  const currentMode = assignment?.scheduleMode ?? "rotation";
  const mode = modeChoice ?? currentMode;
  const samePlan = selected !== null && selected === currentLibraryId;
  const unchanged = selected === null || (samePlan && mode === currentMode);
  // Leaving calendar mode on the same plan removes its future workouts (PRD §8.3).
  const leavingCalendar = samePlan && currentMode === "calendar" && mode === "rotation";
  const items = plans.map((plan) => ({ value: plan.id, label: plan.title }));
  const groups = [
    { key: "plans", label: t("plansGroup"), plans: plans.filter((plan) => !plan.isTemplate) },
    {
      key: "templates",
      label: t("templatesGroup"),
      plans: plans.filter((plan) => plan.isTemplate),
    },
  ].filter((group) => group.plans.length > 0);
  const selectedIsTemplate = plans.some((plan) => plan.id === selected && plan.isTemplate);

  /** Refreshes the summary in place; keeps the page if only the refresh failed. */
  async function refresh() {
    const next = await fetchAll(clientId);
    if (next.kind === "ready") setLoad(next);
  }

  /** Undo of a switch to rotation: back to calendar, then the removed workouts by their own ids. */
  async function restoreCalendar(planId: string, removed: Removed) {
    try {
      const back = await api.clients[":clientId"].assignment.$put({
        param: { clientId },
        json: { planId, localDate: toLocalDateString(), scheduleMode: "calendar" },
      });
      let ok = back.ok;
      for (let i = 0; ok && i < removed.length; i += SCHEDULE_WRITE_MAX) {
        const res = await api.clients[":clientId"].schedule.$post({
          param: { clientId },
          json: { entries: removed.slice(i, i + SCHEDULE_WRITE_MAX) },
        });
        ok = res.ok;
      }
      if (!ok) toast.error(t("undoFailed"));
    } catch {
      toast.error(t("undoFailed"));
    }
    setSaveState("idle");
    await refresh();
    void onAssigned?.();
  }

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || unchanged) return;
    setSaveState("saving");
    try {
      const res = await api.clients[":clientId"].assignment.$put({
        param: { clientId },
        // The same plan changes only its mode: name the client's copy, so a template isn't copied again.
        json: {
          planId: samePlan && assignment ? assignment.planId : selected,
          localDate: toLocalDateString(),
          scheduleMode: mode,
        },
      });
      if (res.status === 409) {
        // Someone else changed the plan meanwhile: show what is assigned now.
        setChoice(null);
        setModeChoice(null);
        setLoad(await fetchAll(clientId));
        return setSaveState("conflict");
      }
      if (!res.ok) return setSaveState("failed");
      const { planId, removed } = await res.json();
      setSavedModeOnly(samePlan);
      await refresh();
      setChoice(null);
      setModeChoice(null);
      setSaveState("saved");
      void onAssigned?.();
      if (removed.length > 0) {
        toast(t("scheduleCleared", { count: removed.length }), {
          action: { label: t("undo"), onClick: () => void restoreCalendar(planId, removed) },
        });
      }
    } catch {
      setSaveState("failed");
    }
  }

  return (
    <section aria-labelledby="client-plan" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 id="client-plan" className="text-base font-semibold">
          {t("heading")}
        </h3>
        {assignment ? (
          <div className="bg-surface flex flex-col gap-1 rounded-lg border p-4">
            <p className="font-medium">{assignment.planTitle}</p>
            <p className="text-muted-foreground text-base md:text-sm">
              {assignment.nextUp
                ? t(assignment.scheduleMode === "calendar" ? "todayScheduled" : "nextUp", {
                    title: assignment.nextUp.title,
                    minutes: assignment.nextUp.estimatedMinutes,
                  })
                : assignment.dayCount === 0
                  ? t("noDays")
                  : assignment.calendar?.entries.some(
                        (e) => e.localDate === toLocalDateString() && e.doneDate !== null,
                      )
                    ? t("doneToday")
                    : t("restToday")}
            </p>
            <p className="text-muted-foreground text-base tabular-nums md:text-sm">
              {assignment.scheduleMode === "calendar"
                ? assignment.week.target === null
                  ? t("weekNothingScheduled")
                  : t("weekScheduled", {
                      completed: assignment.week.completed,
                      target: assignment.week.target,
                    })
                : assignment.week.target === null
                  ? t("weekNoTarget", { completed: assignment.week.completed })
                  : t("week", {
                      completed: assignment.week.completed,
                      target: assignment.week.target,
                    })}
            </p>
            {/* The client's own copy: edits change what they train next, never their history, and
                never the coach's library plan (PRD §8.5). */}
            <Link
              href={`/coach/plans/${assignment.planId}${self ? "" : `?client=${clientId}`}`}
              className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center self-start rounded-sm underline underline-offset-4 outline-none focus-visible:ring-3"
            >
              {t("editPlan")}
            </Link>
          </div>
        ) : (
          <p className="text-muted-foreground text-base md:text-sm">
            {t(self ? "noneSelf" : "none")}
          </p>
        )}
      </div>

      {plans.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-base md:text-sm">{t("noPlans")}</p>
          <Link
            href="/coach/plans"
            className="text-primary focus-visible:ring-ring self-start rounded-sm py-2 underline underline-offset-4 outline-none focus-visible:ring-3"
          >
            {t("goToPlans")}
          </Link>
        </div>
      ) : (
        <form className="flex flex-col gap-3" onSubmit={assign}>
          <div className="flex flex-col gap-1.5">
            <Label id="assign-plan-label">{t("planLabel")}</Label>
            <Select
              items={items}
              value={selected}
              onValueChange={(value) => {
                setChoice(value);
                setSaveState("idle");
              }}
            >
              <SelectTrigger
                aria-labelledby="assign-plan-label"
                className="h-11 w-full md:max-w-sm lg:h-9"
              >
                <SelectValue placeholder={t("planPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {groups.map((group) => (
                  <SelectGroup key={group.key}>
                    <SelectLabel>{group.label}</SelectLabel>
                    {group.plans.map((plan) => (
                      <SelectItem key={plan.id} value={plan.id}>
                        {plan.title}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            {selectedIsTemplate && !unchanged && (
              <p className="text-muted-foreground text-sm">
                {t(self ? "templateCopyHintSelf" : "templateCopyHint")}
              </p>
            )}
            {assignment && !samePlan && (
              <p className="text-muted-foreground text-sm">
                {t(self ? "replaceHintSelf" : "replaceHint")}
              </p>
            )}
            {assignment && selected !== null && !samePlan && currentMode === "calendar" && (
              <p className="text-muted-foreground text-sm">
                {t(self ? "calendarReplaceHintSelf" : "calendarReplaceHint")}
              </p>
            )}
          </div>
          <ScheduleModePicker
            value={mode}
            onChange={(next) => {
              setModeChoice(next);
              setSaveState("idle");
            }}
            disabled={saveState === "saving"}
          />
          {leavingCalendar && (
            <p className="text-muted-foreground text-sm">{t("toRotationHint")}</p>
          )}
          {saveState === "failed" && <ErrorNotice>{t("assignFailed")}</ErrorNotice>}
          <p className="min-h-5 text-sm" aria-live="polite">
            {saveState === "saved"
              ? t(savedModeOnly ? "modeSaved" : "assigned")
              : saveState === "conflict"
                ? t(self ? "conflictSelf" : "conflict")
                : ""}
          </p>
          <Button
            type="submit"
            className="h-11 w-full md:w-auto md:self-start"
            focusableWhenDisabled
            disabled={unchanged || saveState === "saving"}
          >
            {saveState === "saving" ? t("assigning") : samePlan ? t("saveMode") : t("assign")}
          </Button>
        </form>
      )}

      {assignment?.scheduleMode === "calendar" && (
        <ClientSchedule
          clientId={clientId}
          days={assignment.days}
          weekdays={assignment.block?.weekdays ?? []}
          self={self}
          onChanged={() => void refresh()}
        />
      )}
    </section>
  );
}
