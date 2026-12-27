"use client";

import {
  groupByWeek,
  repeatChoices,
  repeatLastWeeks,
  type RepeatWeeks,
  toLocalDateString,
  uuidv7,
} from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import type { Load } from "@/components/schedule-calendar";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/** What a calendar's last weeks held. */
interface LastWeeks {
  /** Null when nothing is on the calendar. */
  lastDate: string | null;
  workouts: { dayId: string; title: string }[];
  lastWeeks: { id: string; localDate: string; dayId: string | null; title: string }[];
}

type Repeated = { id: string; localDate: string; dayId: string }[];

async function fetchLastWeeks(clientId: string): Promise<Load<LastWeeks>> {
  try {
    const res = await api.clients[":clientId"].calendar.workouts.$get({
      param: { clientId },
      query: { date: toLocalDateString() },
    });
    if (!res.ok) return { kind: "failed" };
    const { workouts, lastDate, lastWeeks } = await res.json();
    return { kind: "ready", value: { lastDate, workouts, lastWeeks } };
  } catch {
    return { kind: "failed" };
  }
}

/** Repeats a calendar's last weeks after its last workout (PRD §8.3), shown before it is added. */
export function RepeatWeeksSheet({
  open,
  clientId,
  onClose,
  onAdd,
}: {
  open: boolean;
  clientId: string;
  onClose: () => void;
  onAdd: (entries: Repeated) => Promise<"added" | "full" | "failed">;
}) {
  const t = useTranslations("Schedule");
  // It stays open while saving: closed, a failure would go unseen and a second try could add twice.
  const [saving, setSaving] = useState(false);
  return (
    <Sheet open={open} onOpenChange={(next) => !next && !saving && onClose()}>
      <SheetContent
        side="bottom"
        closeLabel={t("close")}
        className={cn(FOOD_SHEET_CLASS, "gap-0 p-0 md:rounded-2xl")}
      >
        <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
          <SheetTitle className="text-xl font-extrabold tracking-tight">
            {t("repeatWeeks")}
          </SheetTitle>
          <SheetDescription className="text-base leading-relaxed md:text-sm">
            {t("repeatWeeksBody")}
          </SheetDescription>
        </SheetHeader>
        {open && (
          <RepeatBody
            clientId={clientId}
            onAdd={async (entries) => {
              setSaving(true);
              const outcome = await onAdd(entries);
              setSaving(false);
              return outcome;
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function RepeatBody({
  clientId,
  onAdd,
}: {
  clientId: string;
  onAdd: (entries: Repeated) => Promise<"added" | "full" | "failed">;
}) {
  const t = useTranslations("Schedule");
  const format = useFormatter();
  const labelId = useId();
  const [load, setLoad] = useState<Load<LastWeeks>>({ kind: "loading" });
  const [picked, setPicked] = useState<RepeatWeeks | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "failed" | "full">("idle");
  // One set of ids for the same workouts, so a retry after a lost answer never adds them twice.
  const ids = useRef<{ key: string; ids: string[] }>({ key: "", ids: [] });

  useEffect(() => {
    if (load.kind !== "loading") return;
    let active = true;
    void fetchLastWeeks(clientId).then((next) => {
      if (active) setLoad(next);
    });
    return () => {
      active = false;
    };
  }, [clientId, load.kind]);

  if (load.kind !== "ready") {
    return (
      <div className="px-5 pb-5">
        {load.kind === "loading" ? (
          <LoadingState rows={3} />
        ) : (
          <ErrorState
            title={t("loadFailedTitle")}
            description={t("loadFailedBody")}
            onRetry={() => setLoad({ kind: "loading" })}
          />
        )}
      </div>
    );
  }
  const { lastDate, workouts, lastWeeks } = load.value;
  const choices = repeatChoices(lastWeeks);
  if (lastDate === null || choices.length === 0) {
    return (
      <p className="text-muted-foreground px-5 pb-6 text-base md:text-sm">{t("repeatNothing")}</p>
    );
  }
  const weeks = picked ?? (choices.includes(2) ? 2 : choices[0]!);
  const { fill, missing } = repeatLastWeeks({
    lastDate,
    today: toLocalDateString(),
    weeks,
    lastWeeks,
    workouts,
  });

  async function submit() {
    if (state === "saving" || fill.length === 0) return;
    const key = JSON.stringify(fill);
    if (ids.current.key !== key) ids.current = { key, ids: fill.map(() => uuidv7()) };
    setState("saving");
    const outcome = await onAdd(
      fill.map(({ localDate, dayId }, i) => ({ id: ids.current.ids[i]!, localDate, dayId })),
    );
    setState(outcome === "added" ? "idle" : outcome);
  }

  return (
    <>
      <ScrollShadow className="flex min-h-0 flex-col gap-4 px-5 pb-4">
        {choices.length > 1 && (
          <div className="flex flex-col gap-2">
            <span id={labelId} className="text-base font-medium md:text-sm">
              {t("repeatWeeksLabel")}
            </span>
            <ToggleGroup
              aria-labelledby={labelId}
              value={[String(weeks)]}
              onValueChange={([next]) => {
                const choice = choices.find((option) => String(option) === next);
                if (choice) setPicked(choice);
              }}
              className="grid w-full auto-cols-fr grid-flow-col"
            >
              {choices.map((option) => (
                <ToggleGroupItem
                  key={option}
                  value={String(option)}
                  className="bg-surface aria-pressed:bg-primary aria-pressed:text-primary-foreground h-12 rounded-xl text-base font-semibold md:h-10 md:text-sm"
                >
                  {t("weekCount", { count: option })}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        {groupByWeek(fill).map(({ start, days }) => (
          <section key={start} aria-labelledby={`${labelId}-${start}`}>
            <h3
              id={`${labelId}-${start}`}
              className="text-muted-foreground mb-1.5 text-base md:text-sm"
            >
              {t("weekOf", {
                date: format.dateTime(utcDate(start), {
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }),
              })}
            </h3>
            <ul className="bg-surface flex flex-col gap-2 rounded-2xl px-4 py-3">
              {days.map(({ localDate, title }, i) => (
                <li key={i} className="flex gap-3 text-base">
                  <span className="text-muted-foreground w-10 shrink-0">
                    {format.dateTime(utcDate(localDate), { weekday: "short", timeZone: "UTC" })}
                  </span>
                  <span className="min-w-0 font-semibold wrap-break-word">{title}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {missing.length > 0 && (
          <p className="text-muted-foreground text-base leading-relaxed md:text-sm">
            {t("repeatMissing", { count: missing.length, titles: missing.join(", ") })}
          </p>
        )}
      </ScrollShadow>
      <SheetFooter className="px-5 pt-3">
        {state === "failed" && <ErrorNotice>{t("repeatFailed")}</ErrorNotice>}
        {state === "full" && <ErrorNotice>{t("calendarFull")}</ErrorNotice>}
        <Button
          type="button"
          className="h-12 rounded-xl text-base font-semibold md:ml-auto md:h-10 md:text-sm"
          focusableWhenDisabled
          disabled={fill.length === 0 || state === "saving"}
          onClick={() => void submit()}
        >
          {state === "saving" ? t("filling") : t("fill", { count: fill.length })}
        </Button>
      </SheetFooter>
    </>
  );
}
