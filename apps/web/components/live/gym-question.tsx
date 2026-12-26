"use client";

import { MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";

/**
 * A quiet question under an exercise: is it at the gym the client trains at? Only offered while
 * the app doesn't know (`asksGym`), and never in the way of a set.
 */
export function GymQuestion({
  name,
  gym,
  onAnswer,
}: {
  /** The exercise's. */
  name: string;
  /** The gym's name. */
  gym: string;
  onAnswer: (here: boolean) => void;
}) {
  const t = useTranslations("AvailableAt");
  const [open, setOpen] = useState(false);
  const answer = (here: boolean) => {
    setOpen(false);
    onAnswer(here);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={t("isItHereLabel", { name, gym })}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-12 max-w-full items-center gap-1.5 self-start rounded-md text-left text-sm outline-none focus-visible:ring-3"
      >
        <MapPin className="text-primary size-4 shrink-0" aria-hidden="true" />
        <span className="decoration-input min-w-0 break-words underline decoration-dashed underline-offset-4">
          {t("isItHere", { gym })}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="bg-card flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-2xl p-3.5 shadow-xl"
      >
        <PopoverTitle className="text-base font-semibold">
          {t("isItHereTitle", { name, gym })}
        </PopoverTitle>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-xl text-base md:text-sm lg:h-12"
            onClick={() => answer(true)}
          >
            {t("itsHere")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12 rounded-xl text-base md:text-sm lg:h-12"
            onClick={() => answer(false)}
          >
            {t("itsNotHere")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
