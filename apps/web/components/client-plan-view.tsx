"use client";

import {
  type DaySummary,
  isMuscle,
  type ScheduledEntry,
  toLocalDateString,
} from "@formfuel/shared";
import { CalendarDays, ChevronRight, Play } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, type Ref, useState } from "react";
import { FLOATING_ACTION, FloatingAction } from "@/components/floating-action";
import { PageHeader } from "@/components/app-shell";
import { OverviewStates, startHref, useOpenWorkout, useOverview } from "@/components/client-plan";
import { CoachSwitch } from "@/components/coach-switch";
import { useMoveWorkout } from "@/components/move-workout";
import { useMe } from "@/components/me-provider";
import { MuscleDiagram } from "@/components/muscle-indicator";
import { StatusLabel } from "@/components/schedule-status";
import { useScheduledPreview } from "@/components/scheduled-preview";
import { Ring, RingNumber } from "@/components/summary";
import { Button, buttonVariants } from "@/components/ui/button";
import { utcDate } from "@/components/weekly-digest-data";
import { type WorkoutPreview, WorkoutPreviewSheet } from "@/components/workout-preview-sheet";
import { entryStatus } from "@/lib/schedule";
import { cn } from "@/lib/utils";

/**
 * Client Plan (/plan): the plan with this week's progress, then its workouts. On a calendar they
 * are this week's and next week's dates; in rotation, the days in order with the next one marked.
 * Tapping a workout previews its exercises (from the offline workout-day cache) and starts it; the
 * one that is up has its own start button.
 */
export function ClientPlanView() {
  const t = useTranslations("PlanPage");
  const tLive = useTranslations("Live");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;

  const [load, retry] = useOverview();
  const open = useOpenWorkout();
  const [mainButton, setMainButton] = useState<HTMLAnchorElement | null>(null);
  const [preview, setPreview] = useState<WorkoutPreview | null>(null);
  const previewOf = useScheduledPreview();

  const overview = load.kind === "ready" ? load.assignment : null;
  const calendar = overview?.calendar ?? null;
  const today = toLocalDateString();
  const mover = useMoveWorkout({ clientId, today });
  const header = (
    <PageHeader
      title={t("title")}
      actions={
        calendar && (
          <Link
            href="/plan/calendar"
            aria-label={tSchedule("openCalendarLabel")}
            className={buttonVariants({
              variant: "secondary",
              className: "h-11 gap-2 rounded-full px-4 text-sm font-semibold",
            })}
          >
            <CalendarDays className="size-4.5" aria-hidden="true" />
            {tSchedule("openCalendar")}
          </Link>
        )
      }
    />
  );
  // Whose plan to train with, when the client has more than one (no coach is told).
  const coachSwitch = <CoachSwitch inProgress={Boolean(open)} onSwitched={retry} />;
  if (!overview || overview.days.length === 0) {
    return (
      <div className="flex w-full flex-col gap-4">
        {header}
        {coachSwitch}
        <OverviewStates load={load} retry={retry} namespace="PlanPage" />
      </div>
    );
  }

  const { days, dayCount, nextUp, week } = overview;
  const resume = open?.planDayId ? { ...open, planDayId: open.planDayId } : null;
  const targetMet = week.target !== null && week.completed >= week.target;
  const dayOf = (dayId: string | null) => days.find((day) => day.dayId === dayId);

  // The one thing to start or go on with, which floats over the page while its own button is out of
  // view: the open workout, else today's first, else the next in the rotation.
  const todays = calendar?.entries.find(
    (entry) => entry.dayId !== null && ["today", "inProgress"].includes(entryStatus(entry, today)),
  );
  const main = resume
    ? { id: null, href: startHref(resume.planDayId), label: tLive("resume"), spoken: undefined }
    : todays?.dayId
      ? {
          id: todays.id,
          href: startHref(todays.dayId, todays.id),
          label: entryStatus(todays, today) === "today" ? t("startWorkout") : tSchedule("resume"),
          spoken:
            entryStatus(todays, today) === "today"
              ? t("startWorkoutLabel", { title: todays.title })
              : tSchedule("resumeLabelFor", { title: todays.title }),
        }
      : !calendar && nextUp
        ? {
            id: nextUp.dayId,
            href: startHref(nextUp.dayId),
            label: t("startWorkout"),
            spoken: t("startWorkoutLabel", { title: nextUp.title }),
          }
        : null;

  /** From the preview: it makes way for the days to pick from. */
  const moveFrom = (entry: ScheduledEntry) => {
    const openDays = mover.openFor(entry);
    return (
      openDays &&
      (() => {
        setPreview(null);
        openDays();
      })
    );
  };
  const datedRow = (entry: ScheduledEntry) => {
    const status = entryStatus(entry, today);
    const day = dayOf(entry.dayId);
    return (
      <WorkoutRow
        key={entry.id}
        lead={<DateLead date={entry.localDate} />}
        title={entry.title}
        day={day}
        note={
          status === "upcoming" && day && !entry.movedFrom ? undefined : (
            <StatusLabel status={status} movedFrom={entry.movedFrom} className="font-normal" />
          )
        }
        onOpen={() => setPreview(previewOf(entry, today, moveFrom(entry)))}
        startRef={main?.id === entry.id ? setMainButton : undefined}
        start={
          (status === "today" || status === "inProgress") && entry.dayId
            ? {
                href: startHref(entry.dayId, entry.id),
                label: tSchedule(status === "today" ? "startLabelFor" : "resumeLabelFor", {
                  title: entry.title,
                }),
              }
            : undefined
        }
      />
    );
  };
  const thisWeek = calendar?.entries.filter(
    (e) => e.localDate >= week.weekStart && e.localDate <= week.weekEnd,
  );
  const nextWeek = calendar?.entries.filter((e) => e.localDate > week.weekEnd);

  return (
    <div className="flex w-full flex-col gap-4 md:gap-6">
      {header}
      {coachSwitch}

      {resume && (
        <section className="summary-card flex items-center gap-3 py-3.5">
          <span
            className="bg-warning size-2.5 shrink-0 rounded-full motion-safe:animate-pulse"
            aria-hidden="true"
          />
          <p className="min-w-0 flex-1 font-semibold">
            {tLive("inProgress", { title: resume.planDayTitle ?? tLive("untitled") })}
          </p>
          <Link
            ref={setMainButton}
            href={startHref(resume.planDayId)}
            className={buttonVariants({
              className: "h-12 shrink-0 gap-2 rounded-full px-5 text-base font-semibold",
            })}
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            {tLive("resume")}
          </Link>
        </section>
      )}

      <section
        aria-labelledby="plan-title"
        className="summary-card flex items-center gap-4.5 md:p-6"
      >
        <Ring
          value={week.target ? week.completed / week.target : week.completed > 0 ? 1 : 0}
          size={96}
          stroke={11}
          tone={targetMet ? "success" : "primary"}
        >
          <RingNumber
            value={format.number(week.completed)}
            label={week.target !== null ? t("ofTarget", { target: week.target }) : t("doneLabel")}
          />
        </Ring>
        <div className="flex min-w-0 flex-col gap-1">
          <h2
            id="plan-title"
            className="line-clamp-2 text-xl leading-tight font-semibold tracking-tight wrap-break-word md:text-2xl"
          >
            {overview.planTitle}
          </h2>
          <p className="text-muted-foreground">
            {week.target === null
              ? calendar
                ? calendar.next && nextWeek?.length === 0
                  ? tSchedule("restNext", {
                      title: calendar.next.title,
                      date: format.dateTime(utcDate(calendar.next.localDate), {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                        timeZone: "UTC",
                      }),
                    })
                  : tSchedule("clientEmpty")
                : t("doneThisWeek", { count: week.completed })
              : targetMet
                ? t("targetHit")
                : t("leftThisWeek", { count: week.target - week.completed })}
          </p>
        </div>
      </section>

      {thisWeek && nextWeek ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-8">
          {thisWeek.length > 0 && (
            <WorkoutList id="plan-this-week" title={t("thisWeek")}>
              {thisWeek.map(datedRow)}
            </WorkoutList>
          )}
          {nextWeek.length > 0 && (
            <WorkoutList id="plan-next-week" title={t("nextWeek")}>
              {nextWeek.map(datedRow)}
            </WorkoutList>
          )}
        </div>
      ) : (
        <WorkoutList id="plan-days" title={t("rotation")} note={t("anyDay")} columns>
          {days.map((day) => (
            <WorkoutRow
              key={day.dayId}
              lead={
                <>
                  <span className="text-muted-foreground block text-sm">{t("dayLead")}</span>
                  <span className="block text-xl leading-tight font-semibold">
                    {day.position + 1}
                  </span>
                </>
              }
              title={day.title}
              day={day}
              note={day.dayId === nextUp?.dayId ? t("nextUp") : undefined}
              onOpen={() =>
                setPreview({
                  dayId: day.dayId,
                  title: day.title,
                  meta: t("dayOf", { position: day.position + 1, count: dayCount }),
                  start: {
                    href: startHref(day.dayId),
                    label: t("startDay", { title: day.title }),
                  },
                })
              }
              startRef={main?.id === day.dayId ? setMainButton : undefined}
              start={
                day.dayId === nextUp?.dayId
                  ? { href: startHref(day.dayId), label: t("startDay", { title: day.title }) }
                  : undefined
              }
            />
          ))}
        </WorkoutList>
      )}

      {main && (
        <FloatingAction anchor={mainButton}>
          <Link
            href={main.href}
            aria-label={main.spoken}
            className={buttonVariants({ className: FLOATING_ACTION })}
          >
            <Play className="size-5 fill-current" aria-hidden="true" />
            {main.label}
          </Link>
        </FloatingAction>
      )}

      <WorkoutPreviewSheet
        clientId={clientId}
        target={preview}
        onOpenChange={(isOpen) => {
          if (!isOpen) setPreview(null);
        }}
      />
      {mover.sheet}
    </div>
  );
}

function WorkoutList({
  id,
  title,
  note,
  columns = false,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  /** Two columns on a wide screen, for a list that has it to itself. */
  columns?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {note && <p className="text-muted-foreground text-sm">{note}</p>}
      </div>
      <ol className={cn("-mx-1 grid grid-cols-1 gap-1 md:mx-0", columns && "lg:grid-cols-2")}>
        {children}
      </ol>
    </section>
  );
}

/** The day of the week over the date. */
function DateLead({ date }: { date: string }) {
  const format = useFormatter();
  return (
    <>
      <span className="text-muted-foreground block text-sm">
        {format.dateTime(utcDate(date), { weekday: "short", timeZone: "UTC" })}
      </span>
      <span className="block text-xl leading-tight font-semibold">
        {format.dateTime(utcDate(date), { day: "numeric", timeZone: "UTC" })}
      </span>
    </>
  );
}

/**
 * One workout of the plan: when it is, the muscles it works, its name and length. The whole row
 * opens the preview; the one that is up is a filled card with a round start button.
 */
function WorkoutRow({
  lead,
  title,
  day,
  note,
  onOpen,
  start,
  startRef,
}: {
  lead: ReactNode;
  title: string;
  /** Its summary, or undefined once the day is gone from the plan (a finished workout). */
  day: DaySummary | undefined;
  note?: ReactNode;
  onOpen: () => void;
  start?: { href: string; label: string } | undefined;
  startRef?: Ref<HTMLAnchorElement> | undefined;
}) {
  const t = useTranslations("PlanPage");
  const tMuscles = useTranslations("Muscles");
  const format = useFormatter();
  const muscles = (day?.muscleTags ?? []).map((tag) => (isMuscle(tag) ? tMuscles(tag) : tag));
  return (
    <li className={cn("relative rounded-[1.375rem]", start && "bg-surface")}>
      <Button
        type="button"
        variant="ghost"
        onClick={onOpen}
        className={cn(
          "hover:bg-surface dark:hover:bg-surface h-auto min-h-18 w-full justify-start gap-3 rounded-[1.375rem] px-3 py-2 text-left font-normal whitespace-normal",
          start && "hover:bg-surface-raised dark:hover:bg-surface-raised pr-17",
        )}
      >
        <span className="w-9 shrink-0 text-center tabular-nums">{lead}</span>
        <span className="h-13.5 w-18 shrink-0" aria-hidden="true">
          {day && <MuscleDiagram tags={day.muscleTags} className="size-full" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="line-clamp-2 text-lg leading-tight font-semibold tracking-tight">
            {title}
          </span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
            {note}
            {day && <span>{t("minutesShort", { minutes: day.estimatedMinutes })}</span>}
          </span>
          {/* The picture in words: read out on a phone, written out where there is room. */}
          {muscles.length > 0 && (
            <span className="text-muted-foreground truncate text-sm max-md:sr-only">
              {format.list(muscles, { type: "unit" })}
            </span>
          )}
        </span>
        {!start && (
          <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden="true" />
        )}
      </Button>
      {start && (
        <Link
          ref={startRef}
          href={start.href}
          aria-label={start.label}
          className={buttonVariants({
            size: "icon",
            className:
              "focus-visible:ring-offset-surface absolute top-1/2 right-3 size-12 -translate-y-1/2 rounded-full focus-visible:ring-offset-2",
          })}
        >
          <Play className="size-5 fill-current" aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}
