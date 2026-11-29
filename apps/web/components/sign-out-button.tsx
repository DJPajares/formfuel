"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/sign-out";

/** Sign out of this device. Shows an error and stays usable if signing out fails. */
export function SignOutButton({
  label,
  onSignedOut,
}: {
  label?: string | undefined;
  onSignedOut: () => void;
}) {
  const t = useTranslations("Account");
  const [status, setStatus] = useState<"idle" | "signingOut" | "failed">("idle");

  async function run() {
    setStatus("signingOut");
    try {
      await signOut();
    } catch {
      return setStatus("failed");
    }
    setStatus("idle");
    onSignedOut();
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        className="h-11 w-full md:w-auto"
        focusableWhenDisabled
        disabled={status === "signingOut"}
        onClick={() => void run()}
      >
        {status === "signingOut" ? t("signingOut") : (label ?? t("signOut"))}
      </Button>
      <p className="text-sm" aria-live="polite">
        {status === "failed" ? t("signOutFailed") : ""}
      </p>
    </div>
  );
}
