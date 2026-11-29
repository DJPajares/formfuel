"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface Coach {
  coachId: string;
  name: string;
  since: string;
}

/** The active coach, null for none, or undefined when it couldn't be loaded (offline). */
async function fetchCoach(): Promise<Coach | null | undefined> {
  try {
    const res = await api.me.coach.$get();
    return res.ok ? (await res.json()).coach : undefined;
  } catch {
    return undefined;
  }
}

/** On Profile: who coaches the client, and a way to stop (PRD §14.1). */
export function CoachSection() {
  const t = useTranslations("CoachSection");
  const format = useFormatter();
  const { reload } = useMe();
  const [coach, setCoach] = useState<Coach | null>(null);
  const [step, setStep] = useState<"idle" | "confirm" | "ending" | "failed">("idle");

  useEffect(() => {
    void fetchCoach().then((found) => found !== undefined && setCoach(found));
  }, []);

  async function end() {
    setStep("ending");
    try {
      const res = await api.me.coach.$delete();
      if (!res.ok) return setStep("failed");
      setCoach(null);
      // Without a coach the client view closes, and the shell moves the user on.
      await reload();
    } catch {
      setStep("failed");
    }
  }

  if (!coach) return null;
  const date = format.dateTime(new Date(coach.since), { dateStyle: "medium" });

  return (
    <section
      aria-labelledby="coach-heading"
      className="bg-surface flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="coach-heading" className="font-medium">
          {t("title")}
        </h2>
        <p className="text-muted-foreground text-base md:text-sm">
          {coach.name ? t("since", { name: coach.name, date }) : t("sinceUnnamed", { date })}
        </p>
      </div>

      {step === "failed" && <ErrorNotice>{t("endFailed")}</ErrorNotice>}

      {step === "idle" ? (
        <Button
          variant="destructive"
          className="h-11 w-full md:w-auto md:self-start"
          onClick={() => setStep("confirm")}
        >
          {t("end")}
        </Button>
      ) : (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium">{t("endConfirm")}</h3>
          <p className="text-muted-foreground text-base md:text-sm">{t("endExplain")}</p>
          <div className="flex flex-col gap-3 md:flex-row">
            <Button
              variant="destructive"
              className="h-11 w-full md:w-auto"
              focusableWhenDisabled
              disabled={step === "ending"}
              onClick={() => void end()}
            >
              {step === "ending" ? t("ending") : t("endConfirmButton")}
            </Button>
            <Button
              variant="outline"
              className="h-11 w-full md:w-auto"
              disabled={step === "ending"}
              onClick={() => setStep("idle")}
            >
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
