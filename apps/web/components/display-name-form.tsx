"use client";

import { PROFILE_LIMITS } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { calendarChanged } from "@/components/client-plan";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { useOnline } from "@/components/sync-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Moves focus into the field when it opens for an in-place edit. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Sets the user's display name: the one name their coach, clients and invites show. */
export function DisplayNameForm({
  initial,
  showHint = true,
  onSaved,
  onCancel,
}: {
  initial: string;
  showHint?: boolean;
  /** After a save, with the saved name. Called before the account updates. */
  onSaved?: (name: string) => void;
  /** Edits in place: the field takes focus, and Cancel and Save sit under it. */
  onCancel?: () => void;
}) {
  const t = useTranslations("DisplayName");
  const { setMe } = useMe();
  const online = useOnline();
  const id = useId();
  const [name, setName] = useState(initial);
  const [step, setStep] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const trimmed = name.trim();
  const saving = step === "saving";
  const hintId = `${id}-hint`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online || !trimmed || trimmed === initial) return;
    setStep("saving");
    try {
      const res = await api.me.$patch({ json: { displayName: trimmed } });
      if (!res.ok) return setStep("failed");
      // The response is the whole account, so it updates without a second request.
      const me = await res.json();
      setName(me.displayName);
      setStep("saved");
      onSaved?.(me.displayName);
      setMe(me);
      // Refresh cached plan overview in place so derived titles update without clearing offline data.
      void calendarChanged(me.id);
    } catch {
      setStep("failed");
    }
  }

  const saveButton = (
    <Button
      type="submit"
      className="h-11 shrink-0 px-4 md:px-6"
      focusableWhenDisabled
      disabled={saving || !online || !trimmed || trimmed === initial}
    >
      {saving ? t("saving") : t("save")}
    </Button>
  );

  return (
    <form className="flex flex-col gap-3" onSubmit={save}>
      {step === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-name`} className={cn(onCancel && "sr-only")}>
          {t("label")}
        </Label>
        <div className="flex items-start gap-3">
          <Input
            id={`${id}-name`}
            name="displayName"
            autoComplete="name"
            ref={onCancel ? focusOnMount : undefined}
            onKeyDown={(event) => {
              if (onCancel && event.key === "Escape" && !saving) onCancel();
            }}
            required
            maxLength={PROFILE_LIMITS.displayNameMax}
            disabled={saving}
            aria-describedby={showHint || !online ? hintId : undefined}
            placeholder={t("placeholder")}
            className={cn("h-11 min-w-0 flex-1 text-base md:text-base", !onCancel && "md:max-w-sm")}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (step !== "saving") setStep("idle");
            }}
          />
          {!onCancel && saveButton}
        </div>
        {onCancel && (
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={saving}
              onClick={onCancel}
            >
              {t("cancel")}
            </Button>
            {saveButton}
          </div>
        )}
        {(showHint || !online) && (
          <p id={hintId} className="text-muted-foreground text-base md:text-sm">
            {online ? t("hint") : t("offline")}
          </p>
        )}
      </div>
      <p className="text-muted-foreground text-base empty:hidden md:text-sm" aria-live="polite">
        {step === "saved" ? t("saved") : ""}
      </p>
    </form>
  );
}
