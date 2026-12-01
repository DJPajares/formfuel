"use client";

import { PROFILE_LIMITS } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

/** Sets the user's display name: the one name their coach, clients and invites show. */
export function DisplayNameForm({ initial }: { initial: string }) {
  const t = useTranslations("DisplayName");
  const { reload } = useMe();
  const id = useId();
  const [name, setName] = useState(initial);
  const [step, setStep] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const trimmed = name.trim();
  const saving = step === "saving";

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!trimmed || trimmed === initial) return;
    setStep("saving");
    try {
      const res = await api.me.$patch({ json: { displayName: trimmed } });
      if (!res.ok) return setStep("failed");
      setName(trimmed);
      await reload();
      setStep("saved");
    } catch {
      setStep("failed");
    }
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={save}>
      {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`}>{t("label")}</Label>
        <div className="flex flex-col gap-3 md:flex-row md:items-start">
          <div className="flex flex-col gap-1.5 md:max-w-sm md:flex-1">
            <Input
              id={`${id}-name`}
              name="displayName"
              autoComplete="name"
              required
              maxLength={PROFILE_LIMITS.displayNameMax}
              disabled={saving}
              aria-describedby={`${id}-hint`}
              placeholder={t("placeholder")}
              className="h-11 text-base md:text-base"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (step !== "saving") setStep("idle");
              }}
            />
            <p id={`${id}-hint`} className="text-muted-foreground text-base md:text-sm">
              {t("hint")}
            </p>
          </div>
          <Button
            type="submit"
            className="h-11 w-full md:w-auto md:px-6"
            focusableWhenDisabled
            disabled={saving || !trimmed || trimmed === initial}
          >
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {step === "saved" ? t("saved") : ""}
      </p>
    </form>
  );
}
