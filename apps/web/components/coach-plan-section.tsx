"use client";

import { canInvite, CLIENT_LIMITS, type CoachPlan } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { SectionHeading } from "@/components/section-heading";
import { LoadingState } from "@/components/states";
import { MeterBar } from "@/components/summary";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface PlanState {
  plan: CoachPlan;
  clients: number;
}

async function fetchPlan(): Promise<PlanState | "failed"> {
  try {
    const res = await api.me["coach-plan"].$get();
    return res.ok ? await res.json() : "failed";
  } catch {
    return "failed";
  }
}

/** On coach Settings: which plan they're on (PRD §14.3). */
export function CoachPlanSection() {
  const t = useTranslations("CoachPlan");
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <SectionHeading id={id}>{t("title")}</SectionHeading>
      <div className="bg-card rounded-2xl p-4 md:p-5">
        <CoachPlanUse />
      </div>
    </section>
  );
}

/** The coach's plan, and their clients against its limit. Read only: plans can't be bought yet. */
export function CoachPlanUse({
  brief = false,
}: {
  /** Only the plan and the bar, where the text beside it already explains the limit. */
  brief?: boolean;
}) {
  const t = useTranslations("CoachPlan");
  const tStates = useTranslations("States");
  // undefined: loading.
  const [state, setState] = useState<PlanState | "failed" | undefined>(undefined);

  useEffect(() => {
    void fetchPlan().then(setState);
  }, []);
  const retry = useCallback(async () => {
    setState(undefined);
    setState(await fetchPlan());
  }, []);

  if (state === undefined) return <LoadingState rows={1} />;
  if (state === "failed") {
    if (brief) return null;
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorNotice>{t("loadFailed")}</ErrorNotice>
        <Button variant="secondary" className="h-11 rounded-full px-5" onClick={() => void retry()}>
          {tStates("retry")}
        </Button>
      </div>
    );
  }

  const { plan, clients } = state;
  const limit = CLIENT_LIMITS[plan];
  const full = !canInvite(plan, clients);
  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-2xl font-bold tracking-tight">{t(`plan_${plan}`)}</p>
      {/* A coach moved back to Free keeps their clients, but has no limit to show them against. */}
      {limit > 0 && (
        <MeterBar
          label={t("clients")}
          note={t("count", { clients, limit })}
          value={clients / limit}
          tone={full ? "warning" : "primary"}
        />
      )}
      {!brief && (
        <p className="text-muted-foreground text-base md:text-sm">{t(full ? "full" : "hint")}</p>
      )}
    </div>
  );
}
