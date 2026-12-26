"use client";

import { canClientMove, clientMoveWeeks, type ScheduledEntry } from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { cachedEntries, calendarChanged, freshEntries } from "@/components/client-plan";
import { useShortDate } from "@/lib/short-date";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** `changed`: their coach moved or removed it meanwhile. `failed`: it may not have arrived. */
type Outcome = "moved" | "started" | "changed" | "failed";

async function sendMove(
  clientId: string,
  scheduledId: string,
  /** The date it is on as far as the client knows, so their coach's change is never undone. */
  from: string,
  localDate: string,
): Promise<Outcome> {
  try {
    const res = await api.clients[":clientId"].schedule[":scheduledId"].$patch({
      param: { clientId, scheduledId },
      json: { from, localDate },
    });
    if (res.ok) return "moved";
    if (res.status >= 500) return "failed";
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null;
    return body?.error?.code === "session_locked" ? "started" : "changed";
  } catch {
    return "failed";
  }
}

const ERROR = { started: "moveStarted", changed: "moveChanged", failed: "moveFailed" } as const;

/**
 * The client moving one of their own workouts to another day of this week or next (PRD §8.3):
 * `openFor` shows the days for a workout, one tap moves it, and the toast can undo it.
 */
export function useMoveWorkout({
  clientId,
  today,
}: {
  clientId: string | null;
  /** Null until the device's date is known. */
  today: string | null;
}) {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
  /** The workout to move, with this week's and next week's to mark the days that have one. */
  const [open, setOpen] = useState<{
    entry: ScheduledEntry;
    entries: readonly ScheduledEntry[];
  } | null>(null);

  async function move(target: ScheduledEntry, to: string): Promise<Outcome> {
    if (!clientId) return "failed";
    const send = async (from: string, date: string) => {
      const outcome = await sendMove(clientId, target.id, from, date);
      // Also when it didn't go through: it may have arrived, or the calendar changed.
      await calendarChanged(clientId);
      return outcome;
    };
    const outcome = await send(target.localDate, to);
    if (outcome === "changed") {
      // The days on show are out of date.
      setOpen(null);
      toast.error(t("moveChanged"));
    }
    if (outcome !== "moved") return outcome;
    setOpen(null);
    toast(t("moved", { title: target.title, date: shortDate(to) }), {
      action: {
        label: t("undo"),
        onClick: () =>
          void send(to, target.localDate).then((back) => {
            if (back !== "moved") toast.error(t(back === "failed" ? "undoFailed" : ERROR[back]));
          }),
      },
    });
    return outcome;
  }

  function show(id: string, entry: ScheduledEntry) {
    setOpen({ entry, entries: cachedEntries(id) });
    void freshEntries(id).then((entries) =>
      setOpen((now) => (now?.entry === entry ? { entry, entries } : now)),
    );
  }

  return {
    /** Shows the days for a workout, or null when it can't be moved. */
    openFor: (target: ScheduledEntry) =>
      clientId && today && canClientMove(target, today) ? () => show(clientId, target) : null,
    sheet: (
      <Sheet open={open !== null} onOpenChange={(isOpen) => !isOpen && setOpen(null)}>
        <SheetContent side="bottom" scrollable className={FOOD_SHEET_CLASS} closeLabel={t("close")}>
          {open && today && (
            <MoveDays
              key={open.entry.id}
              entry={open.entry}
              today={today}
              entries={open.entries}
              onMove={(to) => move(open.entry, to)}
            />
          )}
        </SheetContent>
      </Sheet>
    ),
  };
}

/** This week and next week, a button for each day it can go to. */
function MoveDays({
  entry,
  today,
  entries,
  onMove,
}: {
  entry: ScheduledEntry;
  today: string;
  entries: readonly ScheduledEntry[];
  onMove: (to: string) => Promise<Outcome>;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const shortDate = useShortDate();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Exclude<Outcome, "moved"> | null>(null);

  async function pick(to: string) {
    if (busy) return;
    setBusy(to);
    setError(null);
    const outcome = await onMove(to);
    setBusy(null);
    if (outcome !== "moved") setError(outcome);
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-4">
      <SheetHeader className="p-0 pr-12 text-left">
        <SheetTitle className="text-2xl font-bold tracking-tight">
          {t("moveTitle", { title: entry.title })}
        </SheetTitle>
        <SheetDescription className="text-base">
          {t("moveFrom", { date: shortDate(entry.localDate) })}
        </SheetDescription>
      </SheetHeader>
      {clientMoveWeeks(today).map((days, week) => (
        <section
          key={days[0]}
          aria-labelledby={`move-week-${week}`}
          className="flex flex-col gap-1"
        >
          <h3 id={`move-week-${week}`} className="px-1 text-base font-semibold">
            {t(week === 0 ? "moveThisWeek" : "moveNextWeekTitle")}
          </h3>
          <ul className="grid grid-cols-7 gap-1">
            {days.map((date) => {
              const here = date === entry.localDate;
              const others = entries.filter((e) => e.localDate === date && e.id !== entry.id);
              const label = format.dateTime(utcDate(date), {
                weekday: "long",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              });
              return (
                <li key={date} className="min-w-0">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={date < today || here || (busy !== null && busy !== date)}
                    aria-busy={busy === date}
                    aria-label={t("moveDay", {
                      date: label,
                      mark: here ? "here" : date === today ? "today" : "no",
                      count: others.length,
                      titles: format.list(others.map((e) => e.title)),
                    })}
                    onClick={() => void pick(date)}
                    className={cn(
                      "bg-surface hover:bg-foreground hover:text-background dark:hover:bg-foreground dark:hover:text-background flex h-17 w-full flex-col items-center justify-center gap-0 rounded-[1.125rem] p-0 tabular-nums",
                      busy === date && "bg-foreground text-background",
                      (date < today || here) && "bg-transparent disabled:opacity-40",
                    )}
                  >
                    <span className={cn("text-sm font-normal", date === today && "font-semibold")}>
                      {format.dateTime(utcDate(date), { weekday: "short", timeZone: "UTC" })}
                    </span>
                    <span className="text-lg leading-tight font-semibold">
                      {format.dateTime(utcDate(date), { day: "numeric", timeZone: "UTC" })}
                    </span>
                    <span className="flex h-2.5 items-center" aria-hidden="true">
                      {others.length > 0 && <span className="size-1.5 rounded-full bg-current" />}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p
        aria-live="polite"
        className={cn("text-sm", error ? "text-destructive" : "text-muted-foreground")}
      >
        {t(error ? ERROR[error] : "moveHint")}
      </p>
    </div>
  );
}
