"use client";

import type { GymRecord } from "@formfuel/shared";
import { Check, ChevronDown, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { setTrainingAt } from "@/lib/offline/availability";
import { cn } from "@/lib/utils";

/**
 * Live workout: the gym the client is training at, as a small chip that opens a popover of their
 * gyms and "Somewhere else". With two or more gyms it asks once per workout.
 */
export function TrainingAtPicker({
  clientId,
  gyms,
  gymId,
  needsPick,
  sessionId,
}: {
  clientId: string;
  sessionId: string | null;
  gyms: readonly GymRecord[];
  gymId: string | null;
  needsPick: boolean;
}) {
  const t = useTranslations("AvailableAt");
  const [open, setOpen] = useState(false);
  const current = gyms.find((gym) => gym.id === gymId);
  const label = current ? current.name : needsPick ? t("whereAsk") : t("elsewhere");

  function pick(id: string | null) {
    setOpen(false);
    void setTrainingAt(clientId, id, sessionId);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={needsPick ? t("whereAsk") : t("trainingAtLabel", { gym: label })}
        className={cn(
          "focus-visible:ring-ring flex h-12 max-w-full min-w-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none focus-visible:ring-3",
          needsPick
            ? "border-primary bg-primary text-primary-foreground"
            : "border-primary/40 bg-primary/10 text-foreground",
        )}
      >
        <MapPin
          className={cn("size-4 shrink-0", !needsPick && "text-primary")}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
        <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="bg-card w-64 rounded-2xl p-1.5 shadow-xl">
        <p className="text-muted-foreground px-3 pt-2 pb-1 text-sm">{t("trainingAt")}</p>
        <div className="flex flex-col">
          {[
            ...gyms.map((gym) => ({ id: gym.id as string | null, name: gym.name })),
            {
              id: null,
              name: t("elsewhere"),
            },
          ].map((option) => {
            const on = !needsPick && option.id === (current?.id ?? null);
            return (
              <Button
                key={option.id ?? "elsewhere"}
                type="button"
                variant="ghost"
                aria-pressed={on}
                className={cn(
                  "h-12 justify-between rounded-xl px-3 text-base font-normal",
                  on && "bg-primary/10",
                )}
                onClick={() => pick(option.id)}
              >
                <span className="truncate">{option.name}</span>
                {on && <Check className="text-primary size-5" aria-hidden="true" />}
              </Button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
