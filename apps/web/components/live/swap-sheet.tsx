"use client";

import { type GymStatus, isMuscle, statusAt, type SwapOption } from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { AvailableAtText } from "@/components/available-at";
import { Button } from "@/components/ui/button";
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
  onPick: (option: SwapOption | null) => void;
}) {
  const t = useTranslations("Live");
  const tAvail = useTranslations("AvailableAt");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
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
          {current && (
            <Button
              type="button"
              variant="ghost"
              className="bg-surface h-auto min-h-14 justify-start rounded-3xl px-4 py-3 text-left text-base whitespace-normal lg:h-auto"
              onClick={() => onPick(null)}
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
                      variant={picked ? "default" : "ghost"}
                      aria-pressed={picked}
                      className={cn(
                        "h-auto min-h-14 w-full flex-col items-start gap-0.5 rounded-3xl px-4 py-3 text-left text-base whitespace-normal lg:h-auto",
                        !picked && "bg-surface",
                      )}
                      onClick={() => onPick(option)}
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
