"use client";

import { type LoadUnit, toDisplayLoad } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { SectionHeading } from "@/components/section-heading";
import { useOnline } from "@/components/sync-status";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";

const UNITS: LoadUnit[] = ["kg", "lb"];
/** The example lift: loads are stored in kilograms and converted only for display (PRD §5). */
const EXAMPLE_KG = 100;

/** Kilograms or pounds, with a live example, on Profile and Settings. */
export function UnitsSection() {
  const t = useTranslations("UnitPreference");
  const { state, setMe } = useMe();
  const online = useOnline();
  const id = useId();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");

  if (state.kind !== "ready") return null;
  const unit = state.me.unitPreference;
  const saving = step === "saving";

  async function choose(next: LoadUnit) {
    if (next === unit) return;
    setStep("saving");
    try {
      const res = await api.me.$patch({ json: { unitPreference: next } });
      if (!res.ok) return setStep("failed");
      setMe(await res.json());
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
          value={[unit]}
          disabled={saving || !online}
          onValueChange={(value) => {
            const next = value[0] as LoadUnit | undefined;
            if (next) void choose(next);
          }}
          className="bg-background grid h-13 w-full grid-cols-2 gap-1 rounded-full border p-1"
        >
          {UNITS.map((option) => (
            <ToggleGroupItem
              key={option}
              value={option}
              className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-full rounded-full text-base font-semibold transition-colors"
            >
              {t(option)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-base tabular-nums md:text-sm" aria-live="polite">
          {saving ? t("saving") : t("example", { value: toDisplayLoad(EXAMPLE_KG, unit), unit })}
        </p>
        <p id={`${id}-hint`} className="text-muted-foreground text-base md:text-sm">
          {online ? t("hint") : t("offline")}
        </p>
        {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      </div>
    </section>
  );
}
