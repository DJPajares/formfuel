"use client";

import { isTimeZone } from "@formfuel/shared";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { SignOutButton } from "@/components/sign-out-button";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { getSupabase } from "@/lib/supabase/client";

type Step = "checking" | "choose" | "saving" | "failed" | "invited";

/** The browser's zone, or nothing if the API wouldn't accept it (e.g. `Etc/Unknown`). */
function browserTimeZone(): string | undefined {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz && isTimeZone(tz) ? tz : undefined;
}

/** Moves focus to a heading that replaces the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** First sign-in: "I'm a coach" or "I was invited by a coach" (PRD §3.6). */
export function FirstRun() {
  const t = useTranslations("Welcome");
  const router = useRouter();
  const [step, setStep] = useState<Step>("checking");

  useEffect(() => {
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) setStep("choose");
        else router.replace("/sign-in");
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

  // Not signed in, or signed in with the wrong account: always offer a way out.
  const signOut = (
    <SignOutButton label={t("useAnother")} onSignedOut={() => router.replace("/sign-in")} />
  );

  if (step === "checking") {
    return (
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {t("checking")}
      </p>
    );
  }

  if (step === "invited") {
    return (
      <div className="flex flex-col gap-4">
        <h2 ref={focusOnMount} tabIndex={-1} className="text-xl font-semibold outline-none">
          {t("invitedTitle")}
        </h2>
        <p className="text-muted-foreground">{t("invitedBody")}</p>
        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          <Button
            variant="outline"
            className="h-11 w-full md:w-auto"
            onClick={() => setStep("choose")}
          >
            {t("back")}
          </Button>
          {signOut}
        </div>
      </div>
    );
  }

  const saving = step === "saving";
  return (
    <div className="flex flex-col gap-4">
      {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      <div className="grid gap-3 md:grid-cols-2" aria-busy={saving}>
        {(["coach", "invited"] as const).map((role) => (
          <Button
            key={role}
            variant="outline"
            focusableWhenDisabled
            disabled={saving}
            onClick={() => void choose(role)}
            className="h-auto min-h-24 flex-col items-start gap-1 p-4 text-left whitespace-normal"
          >
            <span className="text-base font-semibold">{t(role)}</span>
            <span className="text-muted-foreground text-sm font-normal">{t(`${role}Hint`)}</span>
          </Button>
        ))}
      </div>
      <p className="text-muted-foreground min-h-5 text-sm" aria-live="polite">
        {saving ? t("saving") : ""}
      </p>
      {signOut}
    </div>
  );
}
