"use client";

import { useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import type { WorkoutSection } from "@formfuel/shared";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { SECTION_DOT } from "@/components/workout-sections";

export type JumpItem = {
  /** The exercise's index in the workout. */
  index: number;
  /** Its number as the position label counts it: within its section when there are sections. */
  number: number;
  name: string;
  /** Superset tag ("A1"), or null outside a superset. */
  tag: string | null;
  done: number;
  total: number;
};

export type JumpGroup = { section: WorkoutSection; items: JumpItem[] };

/**
 * The exercise position label on the sets page ("Main · 3 of 8") as a button that lists every
 * exercise in a small popover, so one more tap jumps to any of them: back to review logged sets,
 * or ahead to skip. Sections show as headings when the workout has more than one.
 */
export function ExerciseJump({
  label,
  labelClassName,
  groups,
  focus,
  closeSignal = 0,
  onJump,
}: {
  label: ReactNode;
  labelClassName?: string;
  groups: readonly JumpGroup[];
  focus: number;
  /** Closes the list whenever it changes, for example when the rest alarm covers the screen. */
  closeSignal?: number;
  onJump: (index: number) => void;
}) {
  const t = useTranslations("Live");
  const tSection = useTranslations("WorkoutSections");
  const [open, setOpen] = useState(false);
  const currentRef = useRef<HTMLButtonElement>(null);
  const jumped = useRef(false);
  const sectioned = groups.length > 1;
  const [seenSignal, setSeenSignal] = useState(closeSignal);
  // Closed by the signal: focus stays where it went (the rest alarm), not back on the trigger.
  const [signalClosed, setSignalClosed] = useState(false);
  if (seenSignal !== closeSignal) {
    setSeenSignal(closeSignal);
    if (open) {
      setOpen(false);
      setSignalClosed(true);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          jumped.current = false;
          setSignalClosed(false);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className={cn(
              // 48 px tall for live mode; no left overhang on phone, where the demo thumbnail sits.
              "-my-2 -mr-2 h-12 gap-1 rounded-full px-2 text-sm md:-ml-2",
              labelClassName ?? "text-muted-foreground font-medium",
            )}
          />
        }
      >
        {label}
        <span className="sr-only">{t("jumpOpen")}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="center"
        sideOffset={6}
        initialFocus={currentRef}
        // After a jump the trigger is gone (the page shows another exercise); the page focuses
        // the new exercise's name.
        finalFocus={() => !jumped.current && !signalClosed}
        className="bg-card w-80 max-w-[calc(100vw-2rem)] gap-1 rounded-3xl p-2 shadow-xl"
      >
        <PopoverTitle className="text-muted-foreground px-3 pt-2 pb-1 text-xs font-medium">
          {t("jumpTitle")}
        </PopoverTitle>
        <ScrollShadow className="max-h-[min(60dvh,28rem)] overflow-y-auto" size={24}>
          {groups.map((group) => (
            <section key={group.items[0]?.index ?? group.section} className="flex flex-col">
              {sectioned && (
                <h3 className="text-muted-foreground flex items-center gap-2 px-3 pt-2 pb-1 text-xs font-semibold">
                  <span
                    aria-hidden="true"
                    className={cn("size-2 rounded-full", SECTION_DOT[group.section])}
                  />
                  {tSection(group.section)}
                </h3>
              )}
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const current = item.index === focus;
                  const complete = item.total > 0 && item.done === item.total;
                  return (
                    <li key={item.index}>
                      <Button
                        ref={current ? currentRef : undefined}
                        type="button"
                        variant="ghost"
                        aria-current={current ? "step" : undefined}
                        onClick={() => {
                          jumped.current = !current;
                          setOpen(false);
                          if (!current) onJump(item.index);
                        }}
                        className="hover:bg-surface-raised aria-[current=step]:bg-surface-raised h-auto min-h-12 w-full justify-start gap-3 rounded-2xl px-2.5 py-2 text-left font-normal whitespace-normal"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "w-7 shrink-0 text-center text-xs font-semibold tabular-nums",
                            current ? "text-primary" : "text-muted-foreground",
                          )}
                        >
                          {item.tag ?? item.number}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col leading-tight">
                          <span
                            className={cn(
                              "line-clamp-2 text-sm font-semibold",
                              current && "text-primary",
                            )}
                          >
                            {item.tag && <span className="sr-only">{item.tag} </span>}
                            {item.name}
                          </span>
                          {current && (
                            <span className="text-muted-foreground text-xs">
                              {t("overviewCurrent")}
                            </span>
                          )}
                        </span>
                        {complete ? (
                          <span className="text-success flex shrink-0 items-center">
                            <Check className="size-4" strokeWidth={2.75} aria-hidden="true" />
                            <span className="sr-only">{t("overviewDone")}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                            {t("overviewSetsProgress", { done: item.done, total: item.total })}
                          </span>
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </ScrollShadow>
      </PopoverContent>
    </Popover>
  );
}
