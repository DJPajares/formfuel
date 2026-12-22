"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { useOnline } from "@/components/sync-status";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccount, signOutDeleted, stopDeleting } from "@/lib/sign-out";

type Step = "idle" | "busy" | "refused" | "unknown" | "signOutFailed";

/** Deletes the signed-in person's account (PRD §20.3), after they type the confirmation word. */
export function DeleteAccount() {
  const t = useTranslations("DeleteAccount");
  const router = useRouter();
  const online = useOnline();
  const { state } = useMe();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [step, setStep] = useState<Step>("idle");
  // The account is gone but signing out failed: that is all that's left to do.
  const [deleted, setDeleted] = useState(false);

  // Leaving the page mid-way counts as giving up.
  useEffect(() => stopDeleting, []);

  if (state.kind !== "ready") return null;
  const { me } = state;
  const word = t("confirmWord");
  const confirmed = typed.trim().toUpperCase() === word.toUpperCase();
  const busy = step === "busy";
  // Signing out of this device works offline; deleting doesn't.
  const blocked = busy || (!deleted && (!online || !confirmed));

  function change(next: boolean) {
    if (busy || deleted) return;
    if (!next) stopDeleting();
    setOpen(next);
    setTyped("");
    setStep("idle");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (blocked) return;
    setStep("busy");
    if (!deleted) {
      const result = await deleteAccount(me.id);
      if (result !== "deleted") return setStep(result);
      setDeleted(true);
    }
    let everywhere: boolean;
    try {
      everywhere = await signOutDeleted();
    } catch {
      return setStep("signOutFailed");
    }
    // This page can stay alive after leaving it, so it goes back to how it started.
    setOpen(false);
    setTyped("");
    setStep("idle");
    setDeleted(false);
    if (everywhere) toast.success(t("done"));
    else toast(t("doneHere"), { duration: 10_000 });
    router.replace("/sign-in");
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive h-11 w-full md:w-auto"
          />
        }
      >
        {t("open")}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto rounded-2xl p-5 sm:max-w-md">
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle className="text-lg leading-snug font-semibold">{t("title")}</DialogTitle>
            <DialogDescription
              render={<div />}
              className="flex flex-col gap-2 text-base md:text-sm"
            >
              <p>{t("yours")}</p>
              {me.isCoach && <p>{t("coach")}</p>}
              <p>{t("signIn")}</p>
            </DialogDescription>
          </DialogHeader>

          {!deleted && (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-word`}>{t("confirmLabel", { word })}</Label>
              <Input
                id={`${id}-word`}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={busy}
                className="h-11"
              />
            </div>
          )}

          {step === "refused" && <ErrorNotice>{t("failed")}</ErrorNotice>}
          {step === "unknown" && <ErrorNotice>{t("unknown")}</ErrorNotice>}
          {step === "signOutFailed" && <ErrorNotice>{t("signOutFailed")}</ErrorNotice>}
          {!online && !deleted && (
            <output className="text-muted-foreground text-sm">{t("offline")}</output>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {!deleted && (
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-full sm:px-5"
                disabled={busy}
                onClick={() => change(false)}
              >
                {t("cancel")}
              </Button>
            )}
            <Button
              type="submit"
              variant="destructive"
              className="h-11 rounded-full sm:px-5"
              focusableWhenDisabled
              disabled={blocked}
            >
              {busy ? t("deleting") : deleted ? t("signOut") : t("delete")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
