"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { soloSetupHref, useMe } from "@/components/me-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";

/** On coach Settings: solo mode on or off (PRD §19). On, the user plans and logs their own
 * training; it pauses while they have an active coach. */
export function SoloSection() {
  const t = useTranslations("Solo");
  const { state, reload } = useMe();
  const [step, setStep] = useState<"idle" | "saving" | "failed">("idle");

  if (state.kind !== "ready") return null;
  const { me } = state;

  async function set(selfCoached: boolean) {
    setStep("saving");
    try {
      const res = await api.me.$patch({ json: { selfCoached } });
      if (!res.ok) return setStep("failed");
      await reload();
      setStep("idle");
    } catch {
      setStep("failed");
    }
  }

  const saving = step === "saving";
  const status = !me.selfCoached ? "off" : me.hasActiveCoach ? "paused" : "on";

  return (
    <section
      aria-labelledby="solo-heading"
      className="bg-surface flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="solo-heading" className="font-medium">
          {t("title")}
        </h2>
        <p className="text-muted-foreground text-base md:text-sm" aria-live="polite">
          {t(`status_${status}`)}
        </p>
      </div>
      {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      <div className="flex flex-col gap-3 md:flex-row">
        {status === "on" && (
          <Link
            href={soloSetupHref(me)}
            className={buttonVariants({ className: "h-11 w-full md:w-auto md:px-6" })}
          >
            {t("setUp")}
          </Link>
        )}
        <Button
          variant={me.selfCoached ? "outline" : "default"}
          className="h-11 w-full md:w-auto"
          focusableWhenDisabled
          disabled={saving}
          onClick={() => void set(!me.selfCoached)}
        >
          {saving ? t("saving") : me.selfCoached ? t("turnOff") : t("turnOn")}
        </Button>
      </div>
    </section>
  );
}
