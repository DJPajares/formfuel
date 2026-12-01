"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { DisplayNameForm } from "@/components/display-name-form";
import { useMe } from "@/components/me-provider";

/** Moves focus to the confirmation that replaces the form, so keyboard focus isn't lost. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Asks a user who has no name yet (accounts made before names, or with none from sign-in) to add
 * one, so their coach or clients see who they are. After a save it confirms, then is gone on the
 * next visit. */
export function NamePrompt() {
  const t = useTranslations("DisplayName");
  const { state } = useMe();
  const [saved, setSaved] = useState<string | null>(null);

  if (state.kind !== "ready") return null;
  if (saved) {
    return (
      <p
        ref={focusOnMount}
        tabIndex={-1}
        aria-live="polite"
        className="bg-surface rounded-lg border p-4 text-base outline-none md:text-sm"
      >
        {t("promptSaved", { name: saved })}
      </p>
    );
  }
  if (state.me.displayName.trim()) return null;

  // Not a heading: it sits above each page's h1, and must not break the heading order.
  return (
    <section
      aria-labelledby="name-prompt-title"
      className="bg-surface border-primary/40 flex flex-col gap-3 rounded-lg border p-4"
    >
      <p id="name-prompt-title" className="font-medium">
        {t("promptTitle")}
      </p>
      <DisplayNameForm initial="" onSaved={setSaved} />
    </section>
  );
}
