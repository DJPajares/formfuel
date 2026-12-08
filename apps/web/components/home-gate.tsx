"use client";

import { CloudOff, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { EmptyState } from "@/components/empty-state";
import { homeViewFor, useMe, VIEW_HOME } from "@/components/me-provider";
import { ErrorState } from "@/components/states";
import { useOnline } from "@/components/sync-status";
import { buttonVariants } from "@/components/ui/button";
import { clearPendingInvite, readPendingInvite } from "@/lib/pending-invite";
import { cn } from "@/lib/utils";

/** `/`: signed-out visitors see Sign in; signed-in users go to their coach or client view. */
export function HomeGate() {
  const t = useTranslations("Home");
  const tAccount = useTranslations("Account");
  const tStates = useTranslations("States");
  const router = useRouter();
  const { state, reload } = useMe();
  const online = useOnline();

  const target =
    state.kind === "ready"
      ? (() => {
          const view = homeViewFor(state.me);
          // First run: no role yet, so ask which one (PRD §3.6).
          return view ? VIEW_HOME[view] : "/welcome";
        })()
      : undefined;

  const left = useRef(false);
  useEffect(() => {
    // Leave once: a later account reload (or a dev double effect) must not redirect again.
    if (!target || left.current) return;
    left.current = true;
    // Back from sign-in with an invite opened before it: finish accepting first. It's taken once
    // (the invite page has it from the fragment now), so `/` never loops back to it.
    const invite = readPendingInvite();
    if (invite) {
      clearPendingInvite();
      router.replace(`/invite#${invite}`);
      return;
    }
    router.replace(target);
  }, [router, target]);

  if (state.kind === "notConfigured") {
    return (
      <p className="text-muted-foreground text-base md:text-sm">{tAccount("notConfigured")}</p>
    );
  }
  if (state.kind === "failed" && !online) {
    return (
      <EmptyState
        icon={CloudOff}
        title={tStates("offlineTitle")}
        description={tStates("offlineFirst")}
      />
    );
  }
  if (state.kind === "failed") {
    return (
      <ErrorState
        title={tStates("accountFailedTitle")}
        description={tStates("accountFailed")}
        onRetry={() => void reload()}
      />
    );
  }
  if (state.kind === "signedOut") {
    return (
      <div className="flex w-full flex-col items-center gap-5">
        <p className="text-muted-foreground max-w-xs text-base md:text-sm">{t("subtitle")}</p>
        <Link
          href="/sign-in"
          className={cn(
            buttonVariants({ size: "lg" }),
            "h-12 w-full rounded-full text-base font-semibold md:w-auto md:px-8",
          )}
        >
          {t("signIn")}
        </Link>
      </div>
    );
  }
  return (
    <output className="text-muted-foreground flex items-center justify-center gap-2.5 text-base md:text-sm">
      <LoaderCircle
        className="text-primary size-4 shrink-0 motion-safe:animate-spin"
        aria-hidden="true"
      />
      <span>{t("opening")}</span>
    </output>
  );
}
