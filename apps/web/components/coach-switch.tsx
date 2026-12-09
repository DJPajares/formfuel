"use client";

import { Check, ChevronDown, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { initialsOf } from "@/components/profile-card";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** One plan the client can train with: a coach's, or their own (solo mode). */
interface Option {
  id: string;
  name: string;
  own: boolean;
  /** For the initials: the coach's name, or the user's own. */
  initialsFrom: string;
}

/** The client's coaches and whose plan they train with, or null when it couldn't load. */
async function fetchCoaches() {
  try {
    const res = await api.me.coaches.$get();
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function Initials({ option, className }: { option: Option; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold",
        option.own ? "bg-primary/15 text-primary" : "bg-set-working/15 text-set-working",
        className,
      )}
    >
      {initialsOf(option.initialsFrom) || <UserRound className="size-1/2" />}
    </span>
  );
}

/**
 * "Training with ▾" on Plan: a client with more than one coach (or a coach and solo mode) picks
 * whose plan fills their calendar. Nothing is deleted when they switch, and no coach is told.
 * Shown only when there is a choice. `onSwitched` reloads the plan.
 */
export function CoachSwitch({
  inProgress,
  onSwitched,
}: {
  /** A workout is open on this device: switching waits until it's finished or cancelled. */
  inProgress: boolean;
  onSwitched: () => void;
}) {
  const t = useTranslations("CoachSwitch");
  const { state, reload } = useMe();
  const me = state.kind === "ready" ? state.me : null;
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchCoaches>>>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Option | null>(null);
  const [step, setStep] = useState<"idle" | "switching" | "failed">("idle");

  const refresh = useCallback(async () => setData(await fetchCoaches()), []);
  const userId = me?.id;
  useEffect(() => {
    if (userId) void fetchCoaches().then(setData);
  }, [userId]);

  if (!me || !data) return null;
  const options: Option[] = [
    ...data.coaches.map((coach) => ({
      id: coach.coachId,
      name: coach.name || t("unnamedCoach"),
      own: false,
      initialsFrom: coach.name,
    })),
    ...(me.isCoach && me.selfCoached
      ? [{ id: me.id, name: t("you"), own: true, initialsFrom: me.displayName }]
      : []),
  ];
  const current = options.find((option) => option.id === data.trainingWith);
  if (options.length < 2 || !current) return null;

  const label = (option: Option) => (option.own ? t("ownPlan") : option.name);

  async function choose(option: Option, previous: Option, undo = false) {
    // An Undo runs with the popover closed, so its failure is shown as a toast instead.
    const fail = () => {
      if (!undo) return setStep("failed");
      setStep("idle");
      toast.error(t("undoFailed"));
    };
    setStep("switching");
    try {
      const res = await api.me["training-with"].$put({ json: { coachId: option.id } });
      if (!res.ok) return fail();
      setStep("idle");
      setOpen(false);
      setPending(null);
      await Promise.all([refresh(), reload()]);
      onSwitched();
      if (!undo) {
        toast(option.own ? t("switchedOwn") : t("switched", { name: option.name }), {
          action: { label: t("undo"), onClick: () => void choose(previous, option, true) },
        });
      }
    } catch {
      fail();
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Stays open while switching, so a failure is never hidden.
        if (!next && step === "switching") return;
        setOpen(next);
        if (next) {
          setPending(null);
          setStep("idle");
        }
      }}
    >
      <PopoverTrigger
        aria-label={t("trigger", { name: label(current) })}
        className="bg-card hover:bg-surface-raised focus-visible:ring-ring data-popup-open:border-primary flex min-h-12 items-center gap-2.5 self-start rounded-full border py-1.5 pr-4 pl-1.5 text-left outline-none focus-visible:ring-3"
      >
        <Initials option={current} className="size-9 text-sm" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-muted-foreground text-xs">{t("trainingWith")}</span>
          <span className="truncate text-sm font-semibold">{label(current)}</span>
        </span>
        <ChevronDown className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={8}
        className="bg-card w-76 max-w-[calc(100vw-2rem)] gap-1 rounded-3xl p-2 shadow-xl"
      >
        {pending ? (
          <div className="flex flex-col gap-3 p-2">
            <PopoverTitle className="text-base font-semibold">
              {t("confirmTitle", { name: label(pending) })}
            </PopoverTitle>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {pending.own ? t("confirmBodyOwn") : t("confirmBodyCoach", { name: pending.name })}
            </p>
            {step === "failed" && <ErrorNotice>{t("failed")}</ErrorNotice>}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="h-11 flex-1"
                disabled={step === "switching"}
                onClick={() => {
                  setPending(null);
                  setStep("idle");
                }}
              >
                {t("cancel")}
              </Button>
              <Button
                className="h-11 flex-1"
                focusableWhenDisabled
                disabled={step === "switching"}
                onClick={() => void choose(pending, current)}
              >
                {step === "switching" ? t("switching") : t("switch")}
              </Button>
            </div>
          </div>
        ) : (
          <>
            <PopoverTitle className="text-muted-foreground px-3 pt-2 pb-1 text-xs font-medium">
              {t("heading")}
            </PopoverTitle>
            <ul className="flex flex-col gap-0.5">
              {options.map((option) => {
                const active = option.id === current.id;
                return (
                  <li key={option.id}>
                    <Button
                      variant="ghost"
                      aria-current={active ? "true" : undefined}
                      disabled={inProgress && !active}
                      onClick={() => (active ? setOpen(false) : setPending(option))}
                      className="hover:bg-surface-raised aria-[current=true]:bg-surface-raised h-auto min-h-14 w-full justify-start gap-3 rounded-2xl px-2.5 py-2 text-left font-normal whitespace-normal"
                    >
                      <Initials option={option} className="size-9 text-sm" />
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-sm font-semibold">{option.name}</span>
                        <span className="text-muted-foreground text-xs">
                          {active ? t("active") : option.own ? t("ownPlan") : t("coach")}
                        </span>
                      </span>
                      {active && <Check className="text-primary size-5" aria-hidden="true" />}
                    </Button>
                  </li>
                );
              })}
            </ul>
            {inProgress && (
              <p className="text-muted-foreground px-3 py-1 text-xs">{t("inProgress")}</p>
            )}
            <div className="bg-border mx-2 my-1 h-px" aria-hidden="true" />
            <Link
              href="/profile"
              onClick={() => setOpen(false)}
              className="text-muted-foreground hover:bg-surface-raised hover:text-foreground focus-visible:ring-ring flex min-h-11 items-center gap-2.5 rounded-2xl px-3 text-sm outline-none focus-visible:ring-3"
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("manage")}
            </Link>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
