"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { fetchClientProgress } from "@/components/client-progress-data";
import { DeleteAccount } from "@/components/delete-account";
import { useMe } from "@/components/me-provider";
import { SignOutButton } from "@/components/sign-out-button";
import { buttonVariants } from "@/components/ui/button";
import { toLocalDateString } from "@formfuel/shared";

/**
 * For a client without a coach (PRD §3.6): a new account, or one whose coaching ended. They enter
 * their coach's code, and can still look back at the workouts they logged.
 */
export function ConnectCoach() {
  const t = useTranslations("Welcome");
  const router = useRouter();
  const { state } = useMe();
  const userId = state.kind === "ready" ? state.me.id : null;
  const [hasHistory, setHasHistory] = useState(false);

  useEffect(() => {
    if (state.kind === "signedOut") router.replace("/sign-in");
  }, [router, state.kind]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void fetchClientProgress(userId, toLocalDateString()).then((progress) => {
      if (active) setHasHistory((progress?.totalWorkouts ?? 0) > 0);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  if (state.kind === "loading" || state.kind === "signedOut") {
    return (
      <p className="text-muted-foreground text-base md:text-sm" aria-live="polite">
        {t("checking")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2.5">
        <Link
          href="/invite"
          className={buttonVariants({
            size: "lg",
            className:
              "h-12 w-full rounded-full text-base font-semibold md:w-auto md:self-start md:px-8",
          })}
        >
          {t("enterCode")}
        </Link>
        <p className="text-muted-foreground text-base md:text-sm">{t("enterCodeHint")}</p>
      </div>
      {hasHistory && (
        <Link
          href="/profile/progress"
          className="bg-card hover:bg-surface-raised focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-2xl p-4 outline-none focus-visible:ring-3"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="font-semibold">{t("history")}</span>
            <span className="text-muted-foreground text-base md:text-sm">{t("historyHint")}</span>
          </span>
          <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
        </Link>
      )}
      <p className="text-muted-foreground text-base md:text-sm">{t("coachNote")}</p>
      <div className="flex flex-col gap-1 md:flex-row md:items-start md:gap-3">
        <SignOutButton label={t("useAnother")} onSignedOut={() => router.replace("/sign-in")} />
        <DeleteAccount />
      </div>
    </div>
  );
}
