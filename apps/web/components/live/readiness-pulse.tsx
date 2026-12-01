"use client";

import { READINESS_SCALE } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const ITEM_CLASS =
  "h-12 min-w-0 flex-1 text-base tabular-nums lg:h-12 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

type Field = "readinessEnergy" | "readinessSoreness";

/**
 * The optional 3-second readiness check before training (PRD §16): energy and soreness, one tap
 * each. It never blocks the workout: sets can be logged while it shows, and Skip is always there.
 */
export function ReadinessPulse({
  energy,
  soreness,
  onPick,
  onSkip,
}: {
  energy: number | null;
  soreness: number | null;
  onPick: (field: Field, value: number) => void;
  onSkip: () => void;
}) {
  const t = useTranslations("Live");
  const id = useId();
  const rows = [
    {
      field: "readinessEnergy",
      label: t("pulseEnergy"),
      hint: t("pulseEnergyHint"),
      value: energy,
    },
    {
      field: "readinessSoreness",
      label: t("pulseSoreness"),
      hint: t("pulseSorenessHint"),
      value: soreness,
    },
  ] as const;

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="bg-surface flex flex-col gap-3 rounded-xl border p-3 md:gap-4 md:p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={`${id}-title`} className="font-semibold">
            {t("pulseTitle")}
          </h2>
          {/* On a phone the card stays short, so the first set is close. */}
          <p className="text-muted-foreground hidden text-sm md:block">{t("pulseBody")}</p>
        </div>
        <Button type="button" variant="ghost" className="h-12 shrink-0 px-4" onClick={onSkip}>
          {t("pulseSkip")}
        </Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 md:gap-4">
        {rows.map((row) => (
          <div key={row.field} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span id={`${id}-${row.field}`} className="font-medium">
                {row.label}
              </span>
              <span id={`${id}-${row.field}-hint`} className="text-muted-foreground text-sm">
                {row.hint}
              </span>
            </div>
            <ToggleGroup
              aria-labelledby={`${id}-${row.field}`}
              aria-describedby={`${id}-${row.field}-hint`}
              value={row.value === null ? [] : [String(row.value)]}
              onValueChange={(value) => {
                // Tapping the chosen value again keeps it: there is nothing to clear.
                const picked = Number(value[0]);
                if (picked) onPick(row.field, picked);
              }}
              className="flex w-full gap-2"
            >
              {READINESS_SCALE.map((score) => (
                <ToggleGroupItem
                  key={score}
                  value={String(score)}
                  variant="outline"
                  aria-label={t("pulseScore", { label: row.label, score })}
                  className={ITEM_CLASS}
                >
                  {score}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        ))}
      </div>
    </section>
  );
}
