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
 * Decorative: the exercise name and muscles are always written beside it. `texture` is for a thumb
 * drawn about 200 px wide or more: it adds muscle-fibre lines and the soft shading, which small
 * list thumbs leave out to stay light.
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
    const options = { id, shade: texture, texture };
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
