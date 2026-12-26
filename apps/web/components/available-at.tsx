"use client";

import { type GymRecord, type GymSets, isUnset, setGym } from "@formfuel/shared";
import { Check, MapPin, Plus } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Toggle } from "@/components/ui/toggle";
import { type AvailabilityExercise, saveExerciseGyms } from "@/lib/offline/availability";

// Exercise availability (2026-12-12): which of the person's gyms have an exercise. The client
// toggles gym chips; everyone else sees the same pin line, read-only.

export const GYMS_HREF = "/settings#gyms";

/** The names of the gyms that have the exercise, in the person's gym order. */
export function gymNames(gyms: readonly GymRecord[], ids: readonly string[]): string[] {
  return gyms.filter((gym) => ids.includes(gym.id)).map((gym) => gym.name);
}

/**
 * A read-only pin line, for lists (workout preview rows, Swap options, the coach's views). Shows
 * the gyms that have it, or which don't when none is known to; nothing when not set.
 */
export function AvailableAtText({
  gyms,
  sets,
  className,
}: {
  gyms: readonly GymRecord[];
  sets: GymSets | undefined;
  className?: string;
}) {
  const t = useTranslations("AvailableAt");
  const format = useFormatter();
  if (!sets || isUnset(sets)) return null;
  const yes = gymNames(gyms, sets.gymIds);
  const no = gymNames(gyms, sets.notGymIds);
  if (yes.length === 0 && no.length === 0) return null;
  return (
    <span
      className={cn("text-muted-foreground flex min-w-0 items-start gap-1.5 text-sm", className)}
    >
      <MapPin className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="line-clamp-2 min-w-0 break-words">
        <span className="sr-only">{t("srPrefix")}</span>
        {yes.length > 0
          ? format.list(yes, { type: "unit" })
          : t("notAt", { gyms: format.list(no, { type: "unit" }) })}
      </span>
    </span>
  );
}

/** One chip per gym; a pressed chip has the exercise. */
export function GymChips({
  gyms,
  sets,
  onChange,
  exerciseName,
  live = false,
}: {
  gyms: readonly GymRecord[];
  sets: GymSets | undefined;
  onChange: (next: GymSets) => void;
  exerciseName: string;
  live?: boolean;
}) {
  const t = useTranslations("AvailableAt");
  const allIds = gyms.map((gym) => gym.id);
  return (
    <fieldset className={cn("m-0 flex min-w-0 flex-wrap border-0 p-0", live ? "gap-2" : "gap-1.5")}>
      <legend className="sr-only">{t("chipsLabel", { name: exerciseName })}</legend>
      {gyms.map((gym) => {
        const on = sets?.gymIds.includes(gym.id) ?? false;
        return (
          <Toggle
            key={gym.id}
            variant="outline"
            pressed={on}
            onPressedChange={(pressed) => onChange(setGym(sets, gym.id, pressed, allIds))}
            className={cn(
              "text-muted-foreground max-w-full rounded-full px-3.5 text-sm",
              live ? "h-12" : "h-10 lg:h-9",
              "aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground",
            )}
          >
            {on && <Check className="text-primary size-4" aria-hidden="true" />}
            <span className="truncate">{gym.name}</span>
          </Toggle>
        );
      })}
    </fieldset>
  );
}

/**
 * The client's availability for an exercise: a pin line under its name that opens a small
 * popover of gym chips. With no gyms yet, it links to Settings to add them.
 */
export function AvailableAtLine({
  clientId,
  exercise,
  gyms,
  sets,
  live = false,
  className,
}: {
  clientId: string;
  exercise: AvailabilityExercise;
  gyms: readonly GymRecord[];
  sets: GymSets | undefined;
  /** Live workout mode: every control at least 48 px tall. */
  live?: boolean;
  className?: string;
}) {
  const t = useTranslations("AvailableAt");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const yes = gymNames(gyms, sets?.gymIds ?? []);
  const no = gymNames(gyms, sets?.notGymIds ?? []);
  const summary =
    yes.length > 0
      ? format.list(yes, { type: "unit" })
      : no.length > 0
        ? t("notAt", { gyms: format.list(no, { type: "unit" }) })
        : "";

  async function change(next: GymSets) {
    try {
      setFailed(false);
      await saveExerciseGyms(clientId, exercise, next);
    } catch {
      // The device's store couldn't be written (private mode, storage full).
      setFailed(true);
    }
  }

  // The workout asks about gyms once, on its overview: here it only shows what is already known.
  if (live && !summary && !open) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={
          summary
            ? t("editLabel", { name: exercise.name, text: summary })
            : t("addLabel", { name: exercise.name })
        }
        className={cn(
          "text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-8 max-w-full items-start gap-1.5 rounded-md py-1 text-left text-sm outline-none focus-visible:ring-3",
          live && "min-h-12 items-center",
          className,
        )}
      >
        {summary ? (
          <>
            <MapPin className="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2 min-w-0 break-words">{summary}</span>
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
        className="bg-card flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-2xl p-3.5 shadow-xl"
      >
        <p className="text-base font-semibold">{t("editTitle", { name: exercise.name })}</p>
        {gyms.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("noGymsYet")}</p>
        ) : (
          <GymChips
            gyms={gyms}
            sets={sets}
            onChange={(next) => void change(next)}
            exerciseName={exercise.name}
            live={live}
          />
        )}
        {failed && (
          <p role="alert" className="text-danger text-sm">
            {t("saveFailed")}
          </p>
        )}
        <div className="text-muted-foreground flex items-center justify-between gap-3 text-xs">
          <span>{gyms.length > 0 ? t("hint") : null}</span>
          {/* Mid-workout the list stays put: gyms are managed in Settings afterwards. */}
          {!live && (
            <Link
              href={GYMS_HREF}
              className="text-primary focus-visible:ring-ring flex min-h-10 shrink-0 items-center rounded-md text-sm font-medium outline-none focus-visible:ring-3"
              onClick={() => setOpen(false)}
            >
              {gyms.length === 0 ? t("addGyms") : t("manageGyms")}
            </Link>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
