"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";

function browserTimeZone(): string | undefined {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && Intl.supportedValuesOf("timeZone").includes(tz) ? tz : undefined;
}

/** First sign-in: "I'm a coach" or "I was invited by a coach" (PRD §3.6). */
export function FirstRun() {
  const t = useTranslations("Welcome");
  const router = useRouter();
  const [step, setStep] = useState<"choose" | "saving" | "failed" | "invited">("choose");

  useEffect(() => {
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        if (!data.session) router.replace("/sign-in");
      });
  }, [router]);

  async function choose(role: "coach" | "invited") {
    setStep("saving");
    try {
      const timezone = browserTimeZone();
      const res = await api.me.$patch({
        json: {
          ...(timezone && { timezone }),
          ...(role === "coach" && { isCoach: true as const }),
        },
      });
      if (res.status === 401) return router.replace("/sign-in");
      if (!res.ok) return setStep("failed");
      if (role === "coach") router.replace("/");
      else setStep("invited");
    } catch {
      setStep("failed");
    }
  }

  if (step === "invited") {
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <h2 className="text-xl font-semibold">{t("invitedTitle")}</h2>
        <p className="text-muted-foreground">{t("invitedBody")}</p>
        <Button
          variant="outline"
          className="h-11 w-full md:w-auto"
          onClick={() => setStep("choose")}
        >
          {t("back")}
        </Button>
      </div>
    );
  }

  const saving = step === "saving";
  return (
    <div className="flex flex-col gap-4">
      {step === "failed" && (
        <p className="border-destructive/50 rounded-lg border p-3 text-sm" role="alert">
          {t("saveFailed")}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {(["coach", "invited"] as const).map((role) => (
          <Button
            key={role}
            variant="outline"
            disabled={saving}
            onClick={() => void choose(role)}
            className="h-auto min-h-24 flex-col items-start gap-1 p-4 text-left whitespace-normal"
          >
            <span className="text-base font-semibold">{t(role)}</span>
            <span className="text-muted-foreground text-sm font-normal">{t(`${role}Hint`)}</span>
          </Button>
        ))}
      </div>
      {saving && (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          {t("saving")}
        </p>
      )}
    </div>
  );
}
