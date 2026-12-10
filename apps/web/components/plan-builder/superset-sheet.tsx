"use client";

import { sharedSupersetScheme, type SupersetScheme } from "@formfuel/shared";
import { Plus, Unlink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ExerciseThumb } from "@/components/plan-builder/exercise-thumb";
import { SupersetRestField, SupersetSchemeFields } from "@/components/plan-builder/superset-scheme";
import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { PlanExerciseDraft } from "@/lib/plan-types";
import { MuscleZoom } from "@/components/muscle-zoom";

interface SupersetSheetProps {
  open: boolean;
  /** Changes each time the sheet opens, so "same sets" starts from the members as they are. */
  resetKey: number;
  onOpenChange: (open: boolean) => void;
  letter: string;
  members: readonly { item: PlanExerciseDraft; tag: string }[];
  /** Whether another exercise can join (2 to 4 members, room in the session). */
  canAdd: boolean;
  onScheme: (scheme: SupersetScheme) => void;
  onRest: (seconds: number) => void;
  onEditMember: (exerciseId: string) => void;
  onAddExercise: () => void;
  onSplit: () => void;
}

/**
 * One superset's settings: its exercises in order, the sets they share (rounds and reps changed
 * once for all), rest after each round, and splitting it back into single exercises.
 */
export function SupersetSheet({
  open,
  onOpenChange,
  resetKey,
  letter,
  members,
  ...props
}: SupersetSheetProps) {
  const t = useTranslations("PlanBuilder");
  // Keep showing the last superset while the sheet slides away (after a split it's gone).
  const [shown, setShown] = useState({ letter, members });
  if (members.length > 0 && (members !== shown.members || letter !== shown.letter)) {
    setShown({ letter, members });
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        closeLabel={t("supersetSheetClose", { letter: shown.letter })}
        className="bg-surface max-h-[92dvh] gap-0 rounded-t-3xl p-0 md:max-w-lg"
      >
        <SheetTitle className="px-4 pt-4 pr-16 pb-3 text-lg font-bold md:px-5">
          {t("supersetSheetTitle", { letter: shown.letter })}
        </SheetTitle>
        <SupersetSheetBody
          key={resetKey}
          letter={shown.letter}
          members={shown.members}
          {...props}
        />
      </SheetContent>
    </Sheet>
  );
}

function SupersetSheetBody({
  letter,
  members,
  canAdd,
  onScheme,
  onRest,
  onEditMember,
  onAddExercise,
  onSplit,
}: Omit<SupersetSheetProps, "open" | "onOpenChange" | "resetKey">) {
  const t = useTranslations("PlanBuilder");
  const id = useId();
  const shared = sharedSupersetScheme(members.map((m) => m.item));
  const [same, setSame] = useState(shared !== null);
  const first = members[0]?.item.sets[0];
  // The scheme shown: the shared one, else the first exercise's, which "same sets" copies to all.
  const scheme: SupersetScheme = shared ?? {
    rounds: members[0]?.item.sets.length || 3,
    repMin: first?.repMin ?? 8,
    repMax: first?.repMax ?? 12,
  };
  const rest = members.at(-1)?.item.restSeconds ?? 90;

  return (
    <>
      <ScrollShadow className="flex min-h-0 flex-1 flex-col gap-5 px-4 pb-4 md:px-5">
        <section aria-labelledby={`${id}-members`} className="flex flex-col gap-1.5">
          <h3
            id={`${id}-members`}
            className="text-muted-foreground text-xs font-bold tracking-wider uppercase"
          >
            {t("supersetMembersHeading")}
          </h3>
          <ol className="flex flex-col gap-1">
            {members.map(({ item, tag }) => (
              <li
                key={item.id}
                className="bg-card flex min-h-14 items-center gap-3 rounded-xl border px-2.5 py-1.5"
              >
                <span className="text-primary w-7 shrink-0 text-sm font-bold tabular-nums">
                  {tag}
                </span>
                <MuscleZoom
                  name={item.exercise.name}
                  primary={item.exercise.primaryMuscles}
                  secondary={item.exercise.secondaryMuscles}
                  badge="sm"
                  className="h-11 w-15 shrink-0 rounded-lg"
                >
                  <ExerciseThumb
                    primary={item.exercise.primaryMuscles}
                    secondary={item.exercise.secondaryMuscles}
                    className="size-full rounded-lg"
                  />
                </MuscleZoom>
                <span className="min-w-0 flex-1 text-sm font-semibold">{item.exercise.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 shrink-0 px-3 lg:h-9"
                  aria-label={t("supersetEditMemberLabel", { name: item.exercise.name })}
                  onClick={() => onEditMember(item.id)}
                >
                  {t("supersetEditMember")}
                </Button>
              </li>
            ))}
          </ol>
          {canAdd && (
            <Button
              type="button"
              variant="outline"
              className="text-primary hover:text-primary h-12 justify-start gap-2 rounded-xl border-dashed lg:h-10"
              onClick={onAddExercise}
            >
              <Plus className="size-4" aria-hidden="true" />
              {t("supersetAddExercise", { letter })}
            </Button>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <label htmlFor={`${id}-same`} className="text-sm font-semibold">
                {t("supersetSameSets")}
              </label>
              <p id={`${id}-same-hint`} className="text-muted-foreground text-xs">
                {same ? t("supersetSameSetsHint") : t("supersetDifferentSets")}
              </p>
            </div>
            <Switch
              id={`${id}-same`}
              size="lg"
              aria-describedby={`${id}-same-hint`}
              checked={same}
              onCheckedChange={(next) => {
                setSame(next);
                if (next && !shared) onScheme(scheme);
              }}
            />
          </div>
          {same && <SupersetSchemeFields value={scheme} onChange={onScheme} />}
        </section>

        <SupersetRestField value={rest} onChange={onRest} />
      </ScrollShadow>
      <div className="border-t px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:px-5 md:pb-3">
        <Button
          type="button"
          variant="ghost"
          className="text-muted-foreground hover:text-foreground h-12 w-full gap-2 lg:h-10"
          onClick={onSplit}
        >
          <Unlink className="size-4" aria-hidden="true" />
          {t("supersetSplit")}
        </Button>
      </div>
    </>
  );
}
