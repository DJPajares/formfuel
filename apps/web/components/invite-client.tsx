"use client";

import { Check, Copy, Share2, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { inviteUrl } from "@/lib/pending-invite";
import { cn } from "@/lib/utils";

type Step =
  | { kind: "closed" }
  | { kind: "form"; status: "idle" | "creating" | "failed" }
  | { kind: "ready"; url: string; clientName: string | null; expiresAt: string };

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => undefined;

/** Coach creates a single-use invite link (optionally named) inside a calm sheet, then copies or shares it. */
export function InviteClient({ className }: { className?: string }) {
  const t = useTranslations("Invite");
  const format = useFormatter();
  const [step, setStep] = useState<Step>({ kind: "closed" });
  const [name, setName] = useState("");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const canShare = useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => false,
  );

  function close() {
    setStep({ kind: "closed" });
    setName("");
    setCopy("idle");
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStep({ kind: "form", status: "creating" });
    try {
      const clientName = name.trim();
      const res = await api.invites.$post({ json: clientName ? { clientName } : {} });
      if (res.status !== 201) return setStep({ kind: "form", status: "failed" });
      const invite = await res.json();
      setStep({
        kind: "ready",
        url: inviteUrl(invite.token),
        clientName: invite.clientName,
        expiresAt: invite.expiresAt,
      });
    } catch {
      setStep({ kind: "form", status: "failed" });
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <>
      <Button
        size="lg"
        className={cn(
          "h-11 gap-2 rounded-full px-5 text-sm font-semibold motion-safe:active:scale-[0.99]",
          className,
        )}
        onClick={() => setStep({ kind: "form", status: "idle" })}
      >
        <UserPlus className="size-4" aria-hidden="true" />
        {t("start")}
      </Button>

      <Sheet
        open={step.kind !== "closed"}
        onOpenChange={(open) => {
          if (!open && !(step.kind === "form" && step.status === "creating")) close();
        }}
      >
        <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
          {step.kind === "form" && (
            <form
              className="flex flex-col gap-4 px-4 pt-4"
              onSubmit={(event) => void create(event)}
            >
              <SheetHeader className="p-0 pr-12 text-left">
                <SheetTitle className="text-xl font-bold tracking-tight">{t("start")}</SheetTitle>
                <SheetDescription className="text-muted-foreground text-base md:text-sm">
                  {t("nameHint")}
                </SheetDescription>
              </SheetHeader>

              {step.status === "failed" && <ErrorNotice>{t("createFailed")}</ErrorNotice>}

              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-name">{t("nameLabel")}</Label>
                <Input
                  ref={focusOnMount}
                  id="invite-name"
                  name="clientName"
                  autoComplete="off"
                  maxLength={80}
                  className="h-11 text-base"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  type="submit"
                  size="lg"
                  className="h-11 w-full rounded-full sm:w-auto sm:px-6"
                  focusableWhenDisabled
                  disabled={step.status === "creating"}
                >
                  {step.status === "creating" ? t("creating") : t("create")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full rounded-full sm:w-auto sm:px-5"
                  disabled={step.status === "creating"}
                  onClick={close}
                >
                  {t("cancel")}
                </Button>
              </div>
            </form>
          )}

          {step.kind === "ready" && (
            <div className="flex flex-col gap-4 px-4 pt-4">
              <SheetHeader className="p-0 pr-12 text-left">
                <SheetTitle
                  ref={focusOnMount}
                  tabIndex={-1}
                  className="text-xl font-bold tracking-tight outline-none"
                >
                  {step.clientName
                    ? t("readyTitleNamed", { name: step.clientName })
                    : t("readyTitle")}
                </SheetTitle>
                <SheetDescription className="text-muted-foreground text-base md:text-sm">
                  {t("readyBody", {
                    date: format.dateTime(new Date(step.expiresAt), { dateStyle: "medium" }),
                  })}
                </SheetDescription>
              </SheetHeader>

              <Label htmlFor="invite-link" className="sr-only">
                {t("linkLabel")}
              </Label>
              <Input
                id="invite-link"
                readOnly
                value={step.url}
                className="h-11 font-mono text-sm"
                onFocus={(event) => event.target.select()}
              />

              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                <Button
                  size="lg"
                  className="h-11 w-full rounded-full sm:w-auto sm:px-6"
                  onClick={() => void copyLink(step.url)}
                >
                  {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copy === "copied" ? t("copied") : t("copy")}
                </Button>
                {canShare && (
                  <Button
                    variant="outline"
                    className="h-11 w-full rounded-full sm:w-auto sm:px-5"
                    onClick={() => void navigator.share({ url: step.url }).catch(() => undefined)}
                  >
                    <Share2 aria-hidden="true" />
                    {t("share")}
                  </Button>
                )}
                <Button
                  variant="outline"
                  className="h-11 w-full rounded-full sm:w-auto sm:px-5"
                  onClick={close}
                >
                  {t("done")}
                </Button>
              </div>
              <p className="text-sm empty:hidden" aria-live="polite">
                {copy === "failed" ? t("copyFailed") : copy === "copied" ? t("copied") : ""}
              </p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
