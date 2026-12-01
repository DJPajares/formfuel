import { isMuscle, muscleMapFigures } from "@formfuel/shared";
import { cn } from "@/lib/utils";

/**
 * An exercise's visual in the plan builder: the front and back muscle map with its primary and
 * secondary muscles filled (PRD §7). Drawn from `packages/shared`, so it needs no network.
 * Decorative: the exercise name and muscles are always written beside it.
 */
export function ExerciseThumb({
  primary,
  secondary,
  className,
}: {
  primary: readonly string[];
  secondary: readonly string[];
  className?: string;
}) {
  const [front, back] = muscleMapFigures(primary.filter(isMuscle), secondary.filter(isMuscle));
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-background flex shrink-0 items-center justify-center overflow-hidden rounded-xl",
        className,
      )}
    >
      <svg
        viewBox="40 0 320 300"
        focusable="false"
        className="size-full scale-125 [&_.b]:fill-surface-raised [&_.i]:fill-muted-foreground/25 [&_.p]:fill-muscle-primary [&_.s]:fill-muscle-secondary"
        // Static shapes from packages/shared, never user input.
        dangerouslySetInnerHTML={{ __html: front + back }}
      />
    </span>
  );
}
