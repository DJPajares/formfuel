"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { DeleteAccount } from "@/components/delete-account";
import { useMe } from "@/components/me-provider";
import { SectionHeading } from "@/components/section-heading";
import { SignOutButton } from "@/components/sign-out-button";
import { getSupabase } from "@/lib/supabase/client";

interface SignIn {
  email: string;
  provider: string;
}

/** How the user signs in, and Sign out. On Settings, in both views. */
export function AccountSection() {
  const t = useTranslations("Account");
  const { state } = useMe();
  const [signIn, setSignIn] = useState<SignIn | null>(null);

  useEffect(() => {
    if (state.kind !== "ready") return;
    let live = true;
    // The session on this device; it works offline too.
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        const user = data.session?.user;
        if (live && user?.email) {
          setSignIn({ email: user.email, provider: user.app_metadata.provider ?? "email" });
        }
      })
      // Without a session there is nothing to show; the shell handles signing in again.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [state.kind]);

  if (state.kind === "notConfigured") {
    return <p className="text-muted-foreground text-base md:text-sm">{t("notConfigured")}</p>;
  }
  if (state.kind !== "ready") return null;

  return (
    <section aria-labelledby="account-heading" className="flex flex-col gap-2.5">
      <SectionHeading id="account-heading">{t("heading")}</SectionHeading>
      {signIn && (
        <div className="bg-card flex min-h-16 items-center gap-3.5 rounded-2xl border px-4 py-3">
          <span
            aria-hidden="true"
            className="bg-surface-raised text-primary flex size-10 shrink-0 items-center justify-center rounded-xl"
          >
            <Mail className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="font-medium break-all">{signIn.email}</p>
            <p className="text-muted-foreground text-base md:text-sm">
              {t("signInMethod", { provider: signIn.provider })}
            </p>
          </div>
        </div>
      )}
      {/* Signing out flips the account state, and the shell then sends the user to sign in. */}
      <div className="flex flex-col gap-1 md:flex-row md:items-start md:gap-3">
        <SignOutButton onSignedOut={() => undefined} />
        <DeleteAccount />
      </div>
    </section>
  );
}
