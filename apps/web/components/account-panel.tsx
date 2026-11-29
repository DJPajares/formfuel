"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { signOut } from "@/lib/sign-out";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

interface Me {
  displayName: string;
  unitPreference: "kg" | "lb";
  isCoach: boolean;
  hasActiveCoach: boolean;
}

type State =
  { kind: "loading" } | { kind: "signedOut" } | { kind: "failed" } | { kind: "ready"; me: Me };

/** Home page account state: sign-in link, or who is signed in with a sign-out button. */
export function AccountPanel() {
  const t = useTranslations("Account");
  const tHome = useTranslations("Home");
  const format = useFormatter();
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [signingOut, setSigningOut] = useState(false);

  const load = useCallback(async () => {
    const { data } = await getSupabase().auth.getSession();
    if (!data.session) return setState({ kind: "signedOut" });
    try {
      const res = await api.me.$get();
      if (res.status === 401) return setState({ kind: "signedOut" });
      if (!res.ok) return setState({ kind: "failed" });
      const me = await res.json();
      // First run: no role yet, so ask which one (PRD §3.6).
      if (!me.isCoach && !me.hasActiveCoach) return router.replace("/welcome");
      setState({ kind: "ready", me });
    } catch {
      setState({ kind: "failed" });
    }
  }, [router]);

  useEffect(() => {
    if (!isAuthConfigured) return;
    // INITIAL_SESSION fires on subscribe, so this also does the first load. Supabase calls made
    // inside this callback can deadlock, hence the setTimeout.
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setTimeout(() => void load(), 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  if (!isAuthConfigured) {
    return <p className="text-muted-foreground text-sm">{t("notConfigured")}</p>;
  }

  if (state.kind === "loading") {
    return (
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {t("loading")}
      </p>
    );
  }

  if (state.kind === "signedOut") {
    return (
      <Link
        href="/sign-in"
        className={buttonVariants({ size: "lg", className: "h-11 w-full md:w-auto md:px-6" })}
      >
        {tHome("signIn")}
      </Link>
    );
  }

  if (state.kind === "failed") {
    return (
      <div className="flex flex-col gap-3" role="alert">
        <p className="text-sm">{t("loadFailed")}</p>
        <Button
          variant="outline"
          className="h-11 w-full md:w-auto"
          onClick={() => {
            setState({ kind: "loading" });
            void load();
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  }

  const { me } = state;
  const roles = [me.isCoach && t("roleCoach"), me.hasActiveCoach && t("roleClient")].filter(
    (role): role is string => Boolean(role),
  );

  return (
    <section className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
      <div className="flex flex-col gap-1">
        <p className="font-medium">
          {me.displayName ? t("signedInAs", { name: me.displayName }) : t("unnamed")}
        </p>
        <p className="text-muted-foreground text-sm">
          {t("summary", {
            roles: format.list(roles, { type: "conjunction" }),
            units: t("units", { unit: me.unitPreference }),
          })}
        </p>
      </div>
      <Button
        variant="outline"
        className="h-11 w-full md:w-auto"
        disabled={signingOut}
        onClick={async () => {
          setSigningOut(true);
          await signOut();
          setSigningOut(false);
          setState({ kind: "signedOut" });
        }}
      >
        {signingOut ? t("signingOut") : t("signOut")}
      </Button>
    </section>
  );
}
