"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ExerciseDemo } from "@/components/exercise-demo";
import { MuscleDiagram } from "@/components/muscle-indicator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

const SHEET_CLASS =
  "max-h-[85dvh] rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-4";

/** Peekable form cues and on-tap demo video for phone live mode (PRD §7, §9.1). */
export function CuesSheet({
  open,
  onOpenChange,
  name,
  imageUrl,
  muscles,
  cues,
  videoUrl,
  animationClip,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  imageUrl: string | null;
  muscles: string[];
  cues: string[];
  videoUrl: string | null;
  animationClip?: string | null;
}) {
  const t = useTranslations("Live");
  const [broken, setBroken] = useState(false);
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
          <SheetTitle>{name}</SheetTitle>
          <SheetDescription>{t("formCuesDescription")}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          {imageUrl && !broken ? (
            // oxlint-disable-next-line nextjs/no-img-element -- public bucket, works offline without Next optimizer
            <img
              src={imageUrl}
              alt={name}
              className="bg-surface aspect-[4/3] w-full rounded-xl border object-contain"
              onError={() => setBroken(true)}
            />
          ) : (
            <MuscleDiagram tags={muscles} className="bg-surface w-full rounded-xl border p-2" />
          )}
          {cues.length > 0 && (
            <ol aria-label={t("cues")} className="flex flex-col gap-2">
              {cues.map((cue, index) => (
                <li
                  key={`${index}:${cue}`}
                  className="bg-surface-raised flex gap-2.5 rounded-xl p-3 text-base md:text-sm"
                >
                  <span className="text-primary font-semibold tabular-nums">{index + 1}</span>
                  <span>{cue}</span>
                </li>
              ))}
            </ol>
          )}
          <ExerciseDemo
            name={name}
            videoUrl={videoUrl}
            animationClip={animationClip}
            buttonClassName="h-12 w-full justify-center lg:h-12"
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
