"use client";

import { type GymStatus, isMuscle, statusAt, type SwapOption } from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { AvailableAtText } from "@/components/available-at";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { AvailabilityState } from "@/lib/offline/availability";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const SHEET_CLASS =
  "max-h-[85dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4";

/** Pick an exercise to do instead of the planned one, for this session only (PRD §9.1). */
export function SwapSheet({
  open,
  onOpenChange,
  planned,
  current,
  options,
  availability,
  gym,
  askNotHere,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The plan's exercise. */
  planned: { name: string };
  /** The exercise swapped in now, if any. */
  current: SwapOption | null;
  options: SwapOption[];
  /** The client's gyms and each exercise's, shown on each option. */
  availability?: AvailabilityState | undefined;
  /** The gym the client trains at now, if known. */
  gym?: { id: string; name: string } | null;
  /**
   * Offer to remember that the exercise being swapped out isn't at this gym (when that isn't
   * known yet). The switch starts on.
   */
  askNotHere?: { name: string; gymName: string } | null;
  /** `notHere` is true when the client kept "Remember: it isn't here" on. */
  onPick: (option: SwapOption | null, notHere: boolean) => void;
}) {
  const t = useTranslations("Live");
  const tAvail = useTranslations("AvailableAt");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const switchId = useId();
  const [notHere, setNotHere] = useState(true);
  // Back on each time the sheet opens (it opens from code, so onOpenChange doesn't see it).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setNotHere(true);
  }
  const statusOf = (id: string): GymStatus =>
    gym ? statusAt(availability?.byExercise.get(id), gym.id) : "unknown";
  // Ones available here first, ones known not to be here last; otherwise as suggested.
  const rank = { yes: 0, unknown: 1, no: 2 } as const;
  const sorted = options.toSorted((a, b) => rank[statusOf(a.id)] - rank[statusOf(b.id)]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        scrollable
        className={SHEET_CLASS}
        closeLabel={t("swapClose")}
        closeClassName="size-12 lg:size-12"
      >
        <SheetHeader>
          <SheetTitle>{t("swapTitle", { name: planned.name })}</SheetTitle>
          <SheetDescription>{t("swapDescription")}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-2 px-4">
          {/* First, so it's seen before an option is tapped. */}
          {askNotHere && options.length > 0 && (
            <div className="bg-surface-raised flex min-h-14 items-center gap-3 rounded-xl px-4 py-2">
              <label htmlFor={switchId} className="flex-1 text-base md:text-sm">
                {tAvail("rememberNotHere", { name: askNotHere.name, gym: askNotHere.gymName })}
              </label>
              <Switch id={switchId} size="lg" checked={notHere} onCheckedChange={setNotHere} />
            </div>
          )}
          {current && (
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-14 justify-start px-4 py-3 text-left"
              onClick={() => onPick(null, false)}
            >
              {t("swapBack", { name: planned.name })}
            </Button>
          )}
          {options.length === 0 ? (
            <p className="text-muted-foreground py-4 text-base md:text-sm">{t("swapNone")}</p>
          ) : (
            <ul aria-label={t("swapOptions")} className="flex flex-col gap-2">
              {sorted.map((option) => {
                const status = statusOf(option.id);
                const picked = current?.id === option.id;
                return (
                  <li key={option.id}>
                    <Button
                      type="button"
                      variant={picked ? "default" : "outline"}
                      aria-pressed={picked}
                      className="h-auto min-h-14 w-full flex-col items-start gap-1 px-4 py-3 text-left"
                      onClick={() => onPick(option, askNotHere ? notHere : false)}
                    >
                      <span className="font-semibold">{option.name}</span>
                      <span className="text-sm font-normal opacity-80">
                        {format.list(
                          option.primaryMuscles.map((muscle) =>
                            isMuscle(muscle) ? tMuscle(muscle) : muscle,
                          ),
                        )}
                      </span>
                      {gym && status !== "unknown" ? (
                        <span
                          className={cn(
                            "text-sm font-normal whitespace-normal",
                            picked
                              ? "text-primary-foreground"
                              : status === "yes"
                                ? "text-primary"
                                : "text-warning",
                          )}
                        >
                          {status === "yes"
                            ? tAvail("availableHere", { gym: gym.name })
                            : tAvail("notHere", { gym: gym.name })}
                        </span>
                      ) : (
                        availability && (
                          <AvailableAtText
                            gyms={availability.gyms}
                            sets={availability.byExercise.get(option.id)}
                            className={cn(
                              "font-normal whitespace-normal",
                              picked && "text-primary-foreground [&_svg]:text-current",
                            )}
                          />
                        )
                      )}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
