"use client";

import { formatInviteCode } from "@formfuel/shared";
import { Check, Copy, Share2, UserPlus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import { CoachPlanUse } from "@/components/coach-plan-section";
import { FLOATING_ACTION, FloatingAction } from "@/components/floating-action";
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
  | { kind: "full" }
  | { kind: "ready"; url: string; code: string; clientName: string | null; expiresAt: string };

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => undefined;

/** Coach creates a single-use invite (optionally named) inside a calm sheet, then sends its link and
 * code: the link opens on any device, and the code can be typed on the web or in the app. */
export function InviteClient({
  compact = false,
  className,
}: {
  /** One word, for the end of a page title. On a phone it then also floats over the page. */
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations("Invite");
  const tPlan = useTranslations("CoachPlan");
  const format = useFormatter();
  const [step, setStep] = useState<Step>({ kind: "closed" });
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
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
      if (res.status === 409) return setStep({ kind: "full" });
      if (res.status !== 201) return setStep({ kind: "form", status: "failed" });
      const invite = await res.json();
      setStep({
        kind: "ready",
        url: inviteUrl(invite.token),
        code: formatInviteCode(invite.token),
        clientName: invite.clientName,
        expiresAt: invite.expiresAt,
      });
    } catch {
      setStep({ kind: "form", status: "failed" });
    }
  }

  async function copyInvite(message: string) {
    try {
      await navigator.clipboard.writeText(message);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <>
      <Button
        ref={setButton}
        size="lg"
        className={cn(
          "h-11 gap-2 rounded-full px-5 text-sm font-semibold motion-safe:active:scale-[0.99]",
          className,
        )}
        aria-label={compact ? t("start") : undefined}
        onClick={() => setStep({ kind: "form", status: "idle" })}
      >
        <UserPlus className="size-4" aria-hidden="true" />
        {t(compact ? "startShort" : "start")}
      </Button>
      {compact && (
        <FloatingAction anchor={button}>
          <Button
            className={FLOATING_ACTION}
            onClick={() => setStep({ kind: "form", status: "idle" })}
          >
            <UserPlus className="size-5.5" aria-hidden="true" />
            {t("start")}
          </Button>
        </FloatingAction>
      )}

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

          {step.kind === "full" && (
            <div className="flex flex-col gap-4 px-4 pt-4">
              <SheetHeader className="p-0 pr-12 text-left">
                <SheetTitle
                  ref={focusOnMount}
                  tabIndex={-1}
                  className="text-xl font-bold tracking-tight outline-none"
                >
                  {tPlan("fullTitle")}
                </SheetTitle>
                <SheetDescription className="text-muted-foreground text-base md:text-sm">
                  {tPlan("full")}
                </SheetDescription>
              </SheetHeader>
              <CoachPlanUse brief />
              <Button
                className="h-11 w-full rounded-full sm:w-auto sm:self-start sm:px-6"
                onClick={close}
              >
                {t("done")}
              </Button>
            </div>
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

              <dl className="bg-surface-raised flex flex-col items-center gap-1 rounded-2xl p-4">
                <dt className="text-muted-foreground text-sm">{t("codeLabel")}</dt>
                <dd className="text-2xl font-bold tracking-widest tabular-nums select-all">
                  {step.code}
                </dd>
              </dl>
              <div className="flex flex-col gap-2">
                <Label htmlFor="invite-link">{t("linkLabel")}</Label>
                <Input
                  id="invite-link"
                  readOnly
                  value={step.url}
                  className="h-11 text-sm"
                  onFocus={(event) => event.target.select()}
                />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                <Button
                  size="lg"
                  className="h-11 w-full rounded-full sm:w-auto sm:px-6"
                  onClick={() => void copyInvite(t("message", { url: step.url, code: step.code }))}
                >
                  {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copy === "copied" ? t("copied") : t("copy")}
                </Button>
                {canShare && (
                  <Button
                    variant="outline"
                    className="h-11 w-full rounded-full sm:w-auto sm:px-5"
                    onClick={() =>
                      void navigator
                        .share({ text: t("message", { url: step.url, code: step.code }) })
                        .catch(() => undefined)
                    }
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
