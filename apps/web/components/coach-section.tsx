"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

interface Coach {
  coachId: string;
  name: string;
  since: string;
}

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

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
  // undefined: loading; "failed": couldn't load (offline); null: no coach.
  const [coach, setCoach] = useState<Coach | null | "failed" | undefined>(undefined);
  const [step, setStep] = useState<"idle" | "confirm" | "ending" | "failed">("idle");
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    void fetchCoach().then((found) => setCoach(found === undefined ? "failed" : found));
  }, []);

  const retry = useCallback(async () => {
    setCoach(undefined);
    const found = await fetchCoach();
    setCoach(found === undefined ? "failed" : found);
  }, []);

  async function end() {
    setStep("ending");
    try {
      const res = await api.me.coach.$delete();
      if (!res.ok) return setStep("failed");
      setCoach(null);
      // Without a coach the client view closes (unless solo mode is on), and the shell moves the
      // user on.
      await reload();
    } catch {
      setStep("failed");
    }
  }

  if (coach === null) return null;
  if (coach === undefined) return <LoadingState rows={1} />;
  if (coach === "failed") {
    return (
      <section
        aria-labelledby="coach-heading"
        className="bg-surface flex flex-col gap-3 rounded-lg border p-4 md:flex-row md:items-center md:justify-between"
      >
        <div className="flex flex-col gap-1">
          <h2 id="coach-heading" className="font-medium">
            {t("title")}
          </h2>
          <p className="text-muted-foreground text-base md:text-sm">{t("loadFailed")}</p>
        </div>
        <Button variant="outline" className="h-11 w-full md:w-auto" onClick={() => void retry()}>
          {t("retry")}
        </Button>
      </section>
    );
  }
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
          ref={cancelled ? focusOnMount : undefined}
          variant="destructive"
          className="h-11 w-full md:w-auto md:self-start"
          onClick={() => setStep("confirm")}
        >
          {t("end")}
        </Button>
      ) : (
        <div className="flex flex-col gap-3">
          <h3 ref={focusOnMount} tabIndex={-1} className="font-medium outline-none">
            {t("endConfirm")}
          </h3>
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
              onClick={() => {
                setCancelled(true);
                setStep("idle");
              }}
            >
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
