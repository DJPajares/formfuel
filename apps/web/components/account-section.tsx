"use client";

import { useFormatter, useTranslations } from "next-intl";
import { DisplayNameForm } from "@/components/display-name-form";
import { isSolo, useMe } from "@/components/me-provider";
import { SignOutButton } from "@/components/sign-out-button";

/** Who is signed in, their name, roles and units, and Sign out. On Profile (client) and Settings (coach). */
export function AccountSection() {
  const t = useTranslations("Account");
  const format = useFormatter();
  const { state } = useMe();

  if (state.kind === "notConfigured") {
    return <p className="text-muted-foreground text-base md:text-sm">{t("notConfigured")}</p>;
  }
  if (state.kind !== "ready") return null;

  const { me } = state;
  const roles = [
    me.isCoach && t("roleCoach"),
    me.hasActiveCoach && t("roleClient"),
    isSolo(me) && t("roleSolo"),
  ].filter((role): role is string => Boolean(role));

  return (
    <section
      aria-labelledby="account-heading"
      className="bg-surface flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id="account-heading" className="font-medium">
            {me.displayName ? t("signedInAs", { name: me.displayName }) : t("unnamed")}
          </h2>
          <p className="text-muted-foreground text-base md:text-sm">
            {t("summary", {
              roles: format.list(roles, { type: "conjunction" }),
              units: t("units", { unit: me.unitPreference }),
            })}
          </p>
        </div>
        {/* Signing out flips the account state, and the shell then sends the user to sign in. */}
        <SignOutButton onSignedOut={() => undefined} />
      </div>
      {/* Keyed by the saved name, so the field starts from it again after any save. */}
      <DisplayNameForm key={me.displayName} initial={me.displayName} />
    </section>
  );
}
