"use client";

import { AVAILABILITY_LIMITS } from "@formfuel/shared";
import { MapPin, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { saveAvailability } from "@/lib/offline/availability";

// "Available at" (2026-12-08): where the client can do an exercise (gyms, branches, places). The
// client edits it in a small popover; everyone else sees the same pin line, read-only.

export interface AvailableAtExercise {
  id: string;
  name: string;
  primaryMuscles?: readonly string[];
}

/** A read-only pin line, for lists (workout preview rows, Swap options, the coach's views). */
export function AvailableAtText({ text, className }: { text: string; className?: string }) {
  const t = useTranslations("AvailableAt");
  return (
    <span
      className={cn("text-muted-foreground flex min-w-0 items-start gap-1.5 text-sm", className)}
    >
      <MapPin className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="line-clamp-2 min-w-0 break-words">
        <span className="sr-only">{t("srPrefix")}</span>
        {text}
      </span>
    </span>
  );
}

/** The popover's editor. Saves on the device at once, so it works offline. */
function AvailableAtEditor({
  clientId,
  exercise,
  text,
  onDone,
}: {
  clientId: string;
  exercise: AvailableAtExercise;
  text: string;
  onDone: () => void;
}) {
  const t = useTranslations("AvailableAt");
  const id = useId();
  const [draft, setDraft] = useState(text);
  const max = AVAILABILITY_LIMITS.textMaxLength;

  async function save(value: string) {
    await saveAvailability(clientId, exercise, value);
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        void save(draft);
      }}
    >
      <Label htmlFor={id} className="text-base font-semibold">
        {t("editTitle", { name: exercise.name })}
      </Label>
      <Textarea
        id={id}
        value={draft}
        maxLength={max}
        rows={3}
        placeholder={t("placeholder")}
        aria-describedby={`${id}-hint`}
        className="min-h-20 resize-none text-base md:text-base"
        onChange={(event) => setDraft(event.target.value)}
      />
      <p id={`${id}-hint`} className="text-muted-foreground flex justify-between gap-3 text-xs">
        <span>{t("hint")}</span>
        <span aria-hidden="true">{t("count", { count: draft.length, max })}</span>
      </p>
      <div className="flex justify-end gap-2">
        {text !== "" && (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-full px-4"
            onClick={() => void save("")}
          >
            {t("clear")}
          </Button>
        )}
        <Button type="submit" className="h-11 rounded-full px-5">
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/**
 * The client's "Available at" for an exercise: a pin line under its name that opens a small
 * editor. With no text yet, a quiet "Add where it's available".
 */
export function AvailableAtLine({
  clientId,
  exercise,
  text,
  className,
}: {
  clientId: string;
  exercise: AvailableAtExercise;
  text: string;
  className?: string;
}) {
  const t = useTranslations("AvailableAt");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={
          text
            ? t("editLabel", { name: exercise.name, text })
            : t("addLabel", { name: exercise.name })
        }
        className={cn(
          "hover:text-foreground focus-visible:ring-ring flex min-h-8 max-w-full items-start gap-1.5 rounded-md py-1 text-left text-sm outline-none focus-visible:ring-3",
          text ? "text-muted-foreground" : "text-muted-foreground/90",
          className,
        )}
      >
        {text ? (
          <>
            <MapPin className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0 break-words">{text}</span>
          </>
        ) : (
          <>
            <Plus className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{t("add")}</span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="bg-card w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-3.5 shadow-xl"
      >
        <AvailableAtEditor
          clientId={clientId}
          exercise={exercise}
          text={text}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
