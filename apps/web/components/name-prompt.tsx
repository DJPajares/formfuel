"use client";

import { useTranslations } from "next-intl";
import { DisplayNameForm } from "@/components/display-name-form";
import { useMe } from "@/components/me-provider";

/** Asks a user who has no name yet (accounts made before names, or with none from sign-in) to add
 * one, so their coach or clients see who they are. Gone once a name is saved. */
export function NamePrompt() {
  const t = useTranslations("DisplayName");
  const { state } = useMe();
  if (state.kind !== "ready" || state.me.displayName.trim()) return null;

  return (
    <section
      aria-labelledby="name-prompt-heading"
      className="bg-surface border-primary/40 flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="name-prompt-heading" className="font-medium">
          {t("promptTitle")}
        </h2>
        <p className="text-muted-foreground text-base md:text-sm">{t("promptBody")}</p>
      </div>
      <DisplayNameForm initial="" />
    </section>
  );
}
