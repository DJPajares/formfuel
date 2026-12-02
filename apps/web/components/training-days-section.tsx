"use client";

import { MAX_WEEKLY_TARGET, MIN_WEEKLY_TARGET } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { SectionHeading } from "@/components/section-heading";
import { useOnline } from "@/components/sync-status";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";

const DAYS = Array.from(
  { length: MAX_WEEKLY_TARGET - MIN_WEEKLY_TARGET + 1 },
  (_, i) => MIN_WEEKLY_TARGET + i,
);

/** The days a week the client can train, which blocks must fit (PRD §8.5). On Profile. */
export function TrainingDaysSection() {
  const t = useTranslations("TrainingDays");
  const { state, setMe } = useMe();
  const online = useOnline();
  const id = useId();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");

  if (state.kind !== "ready") return null;
  const { me } = state;
  const value = me.trainingDaysPerWeek ?? null;

  async function choose(next: number | null) {
    if (next === value) return;
    setStep("saving");
    try {
      const res = await api.clients[":clientId"]["training-days"].$put({
        param: { clientId: me.id },
        json: { trainingDaysPerWeek: next },
      });
      if (!res.ok) return setStep("failed");
      const { trainingDaysPerWeek } = await res.json();
      setMe({ ...me, trainingDaysPerWeek });
      setStep("idle");
    } catch {
      setStep("failed");
    }
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-2.5">
      <SectionHeading id={`${id}-heading`}>{t("title")}</SectionHeading>
      <div className="bg-card flex flex-col gap-3.5 rounded-2xl border p-4 md:p-5">
        <ToggleGroup
          aria-labelledby={`${id}-heading`}
          aria-describedby={`${id}-hint`}
          value={[value === null ? "none" : String(value)]}
          disabled={step === "saving" || !online}
          onValueChange={(next: string[]) => {
            const picked = next[0];
            if (picked) void choose(picked === "none" ? null : Number(picked));
          }}
          spacing={1}
          className="flex flex-wrap"
        >
          <ToggleGroupItem
            value="none"
            className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-11 rounded-full px-4 font-semibold"
          >
            {t("unset")}
          </ToggleGroupItem>
          {DAYS.map((count) => (
            <ToggleGroupItem
              key={count}
              value={String(count)}
              aria-label={t("option", { count })}
              className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground size-11 rounded-full font-semibold"
            >
              {count}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p id={`${id}-hint`} className="text-muted-foreground text-base md:text-sm">
          {online ? t("hint") : t("offline")}
        </p>
        {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      </div>
    </section>
  );
}
