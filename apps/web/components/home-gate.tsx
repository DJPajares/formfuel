"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { homeViewFor, useMe, VIEW_HOME } from "@/components/me-provider";
import { CloudOff } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { ErrorState, LoadingState } from "@/components/states";
import { useOnline } from "@/components/sync-status";
import { buttonVariants } from "@/components/ui/button";
import { clearPendingInvite, readPendingInvite } from "@/lib/pending-invite";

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
    return <p className="text-muted-foreground text-sm">{tAccount("notConfigured")}</p>;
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
      <Link
        href="/sign-in"
        className={buttonVariants({ size: "lg", className: "h-11 w-full md:w-auto md:px-6" })}
      >
        {t("signIn")}
      </Link>
    );
  }
  return <LoadingState rows={1} />;
}
