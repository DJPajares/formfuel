"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { clientPageHref } from "@/components/client-workspace";
import { isSolo, useMe } from "@/components/me-provider";
import { buttonVariants } from "@/components/ui/button";

/** True when the signed-in user plans their own training (solo mode, no active coach). */
export function useIsSolo(): boolean {
  const { state } = useMe();
  return state.kind === "ready" && isSolo(state.me);
}

/** For a solo user, a link from an empty client screen to where they fix it: their own plan or
 * nutrition page in the coach view, or Plans (edit a plan's days). Renders nothing for anyone
 * else. */
export function SoloSetupLink({ to }: { to: "plan" | "nutrition" | "plans" }) {
  const t = useTranslations("Solo");
  const { state } = useMe();
  if (state.kind !== "ready" || !isSolo(state.me)) return null;
  return (
    <Link
      href={to === "plans" ? "/coach/plans" : clientPageHref(state.me.id, to)}
      className={buttonVariants({ className: "h-11 w-full md:w-auto md:px-6" })}
    >
      {to === "plans" ? t("openPlans") : t("setUp")}
    </Link>
  );
}
