"use client";

import { initialsOf } from "@formfuel/shared";
import { ArrowRight, ChevronDown, Ellipsis, UserPlus, UserRound } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { CoachProfileDetails, useCoachWhere } from "@/components/coach-profile-card";
import { useMe } from "@/components/me-provider";
import { SectionHeading } from "@/components/section-heading";
import { LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type CoachProfile, hasCoachDetails } from "@/lib/coach-profile";

interface Coach {
  coachId: string;
  name: string;
  since: string;
  profile: CoachProfile | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

type Coaches = { trainingWith: string | null; coaches: Coach[] };

/** The client's coaches, or undefined when they couldn't be loaded (offline). */
async function fetchCoaches(): Promise<Coaches | undefined> {
  try {
    const res = await api.me.coaches.$get();
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

/** On Profile: who coaches the client, and a way to stop with each (PRD §14.1). */
export function CoachSection() {
  const t = useTranslations("CoachSection");
  // undefined: loading; "failed": couldn't load (offline).
  const [data, setData] = useState<Coaches | "failed" | undefined>(undefined);

  const load = useCallback(async () => {
    const found = await fetchCoaches();
    setData(found === undefined ? "failed" : found);
  }, []);

  useEffect(() => {
    void fetchCoaches().then((found) => setData(found === undefined ? "failed" : found));
  }, []);

  if (data !== undefined && data !== "failed" && data.coaches.length === 0) return null;

  let body;
  if (data === undefined) {
    body = <LoadingState rows={1} />;
  } else if (data === "failed") {
    body = (
      <div className="bg-card flex flex-col gap-3 rounded-2xl border p-4 md:flex-row md:items-center md:justify-between">
        <p className="text-muted-foreground text-base md:text-sm">{t("loadFailed")}</p>
        <Button
          variant="outline"
          className="h-11 w-full md:w-auto"
          onClick={() => {
            setData(undefined);
            void load();
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );
  } else {
    // "Your plan now" only helps when there is more than one plan to train with.
    const several = data.coaches.length > 1 || data.trainingWith !== data.coaches[0]?.coachId;
    body = data.coaches.map((coach) => (
      <CoachCard
        key={coach.coachId}
        coach={coach}
        trainingNow={several && coach.coachId === data.trainingWith}
        onEnded={load}
      />
    ));
  }

  return (
    <section aria-labelledby="coach-heading" className="flex flex-col gap-2.5">
      <SectionHeading id="coach-heading">
        {t("title", { count: data && data !== "failed" ? data.coaches.length : 1 })}
      </SectionHeading>
      {body}
    </section>
  );
}

/** On Profile: the way in for a coach's invite code, without their link (PRD §14.1). */
export function InviteCodeLink() {
  const t = useTranslations("AcceptInvite");
  return (
    <Link
      href="/invite"
      className="bg-surface hover:bg-surface-raised focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-xl border px-4 py-3 outline-none focus-visible:ring-3"
    >
      <span className="bg-primary/15 text-primary grid size-10 shrink-0 place-items-center rounded-full">
        <UserPlus className="size-5" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{t("profileTitle")}</span>
        <span className="text-muted-foreground text-sm">{t("profileBody")}</span>
      </span>
      <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
    </Link>
  );
}

/** One coach, with "stop training" kept one step away in a sheet so it isn't always on screen. */
function CoachCard({
  coach,
  trainingNow,
  onEnded,
}: {
  coach: Coach;
  trainingNow: boolean;
  onEnded: () => Promise<void>;
}) {
  const t = useTranslations("CoachSection");
  const format = useFormatter();
  const { reload } = useMe();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"idle" | "ending" | "failed">("idle");
  // When the page opened, for "together for N weeks".
  const [openedAt] = useState(Date.now);

  async function end() {
    setStep("ending");
    try {
      const res = await api.me.coaches[":coachId"].$delete({ param: { coachId: coach.coachId } });
      if (!res.ok) return setStep("failed");
      setOpen(false);
      // Without a coach the client view closes (unless solo mode is on), and the shell moves the
      // user on.
      await Promise.all([onEnded(), reload()]);
    } catch {
      setStep("failed");
    }
  }

  const since = new Date(coach.since);
  const name = coach.name || t("unnamed");
  const weeks = Math.max(0, Math.floor((openedAt - since.getTime()) / WEEK_MS));
  const together = t("together", {
    weeks,
    date: format.dateTime(since, { dateStyle: "medium" }),
  });
  return (
    <div className="bg-card flex flex-col rounded-2xl border">
      <div className="flex items-center gap-4 py-3.5 pr-2 pl-4">
        <div
          aria-hidden="true"
          className="border-set-working text-set-working bg-surface-raised flex size-13 shrink-0 items-center justify-center rounded-full border-2 text-lg font-bold"
        >
          {initialsOf(coach.name) || <UserRound className="size-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-lg font-semibold">{name}</span>
            {trainingNow && (
              <span className="bg-primary/15 text-primary rounded-full px-2 py-0.5 text-xs font-semibold">
                {t("trainingNow")}
              </span>
            )}
          </p>
          {coach.profile?.headline && <p className="wrap-anywhere">{coach.profile.headline}</p>}
          <p className="text-muted-foreground text-base md:text-sm">{together}</p>
        </div>
        <Sheet
          open={open}
          onOpenChange={(next) => {
            // Stays open while stopping, so a failure is never hidden.
            if (!next && step === "ending") return;
            setOpen(next);
            if (next) setStep("idle");
          }}
        >
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground size-11 shrink-0"
            aria-label={t("options", { name })}
            onClick={() => setOpen(true)}
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </Button>
          <SheetContent
            side="bottom"
            className="gap-4 rounded-t-3xl px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:rounded-2xl md:pb-6"
          >
            <div className="flex items-center gap-4">
              <div
                aria-hidden="true"
                className="border-set-working text-set-working bg-surface-raised flex size-13 shrink-0 items-center justify-center rounded-full border-2 text-lg font-bold"
              >
                {initialsOf(coach.name) || <UserRound className="size-6" />}
              </div>
              <SheetTitle className="text-xl font-bold">{t("endConfirm", { name })}</SheetTitle>
            </div>
            <SheetDescription className="text-base leading-relaxed">
              {t("endExplain")}
            </SheetDescription>
            {step === "failed" && <ErrorNotice>{t("endFailed")}</ErrorNotice>}
            <div className="flex flex-col gap-3 md:flex-row-reverse">
              <SheetClose
                render={<Button className="h-12 md:flex-1" disabled={step === "ending"} />}
              >
                {t("keep")}
              </SheetClose>
              <Button
                variant="outline"
                className="border-danger/50 text-danger hover:bg-danger/10 hover:text-danger h-12 md:flex-1"
                focusableWhenDisabled
                disabled={step === "ending"}
                onClick={() => void end()}
              >
                {step === "ending" ? t("ending") : t("endConfirmButton")}
              </Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {hasCoachDetails(coach.profile) && <CoachAbout profile={coach.profile} />}
    </div>
  );
}

/** What the coach wrote on their Profile, one tap away so the card stays short. */
function CoachAbout({ profile }: { profile: CoachProfile }) {
  const t = useTranslations("CoachSection");
  const where = useCoachWhere(profile);
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-t px-4 pt-1 pb-3">
      <Button
        variant="ghost"
        className="text-primary -ml-3 h-11"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <ChevronDown
          className={cn("size-4 motion-safe:transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
        {open ? t("hideProfile") : t("showProfile")}
      </Button>
      {/* Kept in the page while hidden, so aria-controls always points at it. */}
      <div id={id} hidden={!open} className="flex flex-col gap-3 pt-1">
        {where && <p className="text-muted-foreground text-sm">{where}</p>}
        <CoachProfileDetails profile={profile} />
      </div>
    </div>
  );
}
