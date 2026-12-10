"use client";

import { isMuscle, type SwapOption } from "@formfuel/shared";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { AvailableAtText } from "@/components/available-at";
import { Button } from "@/components/ui/button";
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
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The plan's exercise. */
  planned: { name: string };
  /** The exercise swapped in now, if any. */
  current: SwapOption | null;
  options: SwapOption[];
  /** The client's "Available at" by exercise id, shown on each option. */
  availability?: ReadonlyMap<string, string>;
  onPick: (option: SwapOption | null) => void;
}) {
  const t = useTranslations("Live");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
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
              variant="outline"
              className="h-auto min-h-14 justify-start px-4 py-3 text-left"
              onClick={() => onPick(null)}
            >
              {t("swapBack", { name: planned.name })}
            </Button>
          )}
          {options.length === 0 ? (
            <p className="text-muted-foreground py-4 text-base md:text-sm">{t("swapNone")}</p>
          ) : (
            <ul aria-label={t("swapOptions")} className="flex flex-col gap-2">
              {options.map((option) => (
                <li key={option.id}>
                  <Button
                    type="button"
                    variant={current?.id === option.id ? "default" : "outline"}
                    aria-pressed={current?.id === option.id}
                    className="h-auto min-h-14 w-full flex-col items-start gap-1 px-4 py-3 text-left"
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
                    {availability?.get(option.id) && (
                      <AvailableAtText
                        text={availability.get(option.id)!}
                        className={cn(
                          "font-normal whitespace-normal",
                          current?.id === option.id &&
                            "text-primary-foreground [&_svg]:text-current",
                        )}
                      />
                    )}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
