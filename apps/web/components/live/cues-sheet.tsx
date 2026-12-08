"use client";

import { CirclePlay } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { MuscleDiagram } from "@/components/muscle-indicator";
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

/**
 * Peekable form cues for phone live mode (PRD §7, §9.1). "Play demo" closes the sheet and plays
 * the demo in the exercise card, where it stays one tap away.
 */
export function CuesSheet({
  open,
  onOpenChange,
  name,
  imageUrl,
  muscles,
  cues,
  onPlayDemo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  imageUrl: string | null;
  muscles: string[];
  cues: string[];
  /** Absent when the exercise has no demo. */
  onPlayDemo?: () => void;
}) {
  const t = useTranslations("Live");
  const tDemo = useTranslations("ExerciseDemo");
  const [broken, setBroken] = useState(false);
  // Set by "Play demo", so closing hands focus to the demo's close button, not the Cue row.
  const toDemo = useRef(false);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) toDemo.current = false;
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        scrollable
        className={SHEET_CLASS}
        closeLabel={t("swapClose")}
        closeClassName="size-12 lg:size-12"
        finalFocus={() =>
          toDemo.current ? (document.querySelector<HTMLElement>("[data-demo-close]") ?? true) : true
        }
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
            <MuscleDiagram
              tags={muscles}
              texture
              className="bg-surface w-full rounded-xl border p-2"
            />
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
          {onPlayDemo && (
            <Button
              type="button"
              className="h-12 w-full gap-2 text-base font-semibold lg:h-12"
              onClick={() => {
                toDemo.current = true;
                onPlayDemo();
              }}
            >
              <CirclePlay className="size-5" aria-hidden="true" />
              {tDemo("play")}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
