import {
  isMuscle,
  MUSCLE_MAP_COMPACT_VIEWBOX,
  muscleMapDefs,
  muscleMapFigures,
} from "@formfuel/shared";
import { useId, useMemo } from "react";
import { cn } from "@/lib/utils";

/**
 * An exercise's visual: the front and back muscle map with its primary and
 * secondary muscles filled (PRD §7). Drawn from `packages/shared`, so it needs no network.
 * Decorative: the exercise name and muscles are always written beside it. Every size gets the soft
 * shading and face, hand and foot detail. `texture` adds muscle-fibre lines: use it for a preview
 * drawn about 128 px wide or more, since the lines don't show in small list thumbs and are heavy.
 */
export function ExerciseThumb({
  primary,
  secondary,
  texture = false,
  className,
}: {
  primary: readonly string[];
  secondary: readonly string[];
  texture?: boolean;
  className?: string;
}) {
  const id = useId();
  const primaryKey = primary.join(",");
  const secondaryKey = secondary.join(",");
  const html = useMemo(() => {
    const options = { id, texture };
    const [front, back] = muscleMapFigures(
      primaryKey.split(",").filter(isMuscle),
      secondaryKey.split(",").filter(isMuscle),
      "compact",
      options,
    );
    return muscleMapDefs(options) + front + back;
  }, [id, primaryKey, secondaryKey, texture]);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "bg-background flex shrink-0 items-center justify-center overflow-hidden rounded-xl",
        className,
      )}
    >
      <svg
        viewBox={MUSCLE_MAP_COMPACT_VIEWBOX}
        focusable="false"
        className="muscle-map size-full"
        // Static shapes from packages/shared, never user input.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </span>
  );
}
