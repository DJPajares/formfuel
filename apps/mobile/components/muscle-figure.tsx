import {
  isMuscle,
  muscleMapDetail,
  muscleMapFibres,
  muscleMapPaths,
  MUSCLE_MAP_COMPACT_VIEWBOX,
  MUSCLE_MAP_SIDE_VIEWBOX,
  type MuscleMapSide,
} from "@formfuel/shared";
import { memo, useMemo } from "react";
import { View } from "react-native";
import { Text } from "./text";
import Svg, { ClipPath, Defs, G, Path } from "react-native-svg";
import { useTranslations } from "use-intl";
import { useColors } from "./colors";

/** Cropped close to both figures, hand tip to hand tip. */
export const CLOSE_VIEWBOX = "55 0 290 268";

/**
 * The body from the front and the back with the worked muscles filled in (PRD §4.1). It fills the
 * box around it, which is about 4:3. Decorative: the muscles are always named beside it.
 */
export const MuscleFigure = memo(function MuscleFigure({
  primary,
  secondary = [],
  large = false,
  side,
}: {
  primary: readonly string[];
  secondary?: readonly string[];
  /** Cropped close, with the muscle fibres, face, hands and feet, which can't be seen when it is small. */
  large?: boolean;
  /** Only the front or the back, in a box as wide as that body. */
  side?: MuscleMapSide;
}) {
  const colors = useColors();
  const main = primary.join();
  const also = secondary.join();
  const sides = useMemo(() => (side ? [side] : undefined), [side]);
  const paths = useMemo(
    () => muscleMapPaths(main.split(",").filter(isMuscle), also.split(",").filter(isMuscle), sides),
    [main, also, sides],
  );
  const detail = useMemo(() => (large ? muscleMapDetail(sides) : null), [large, sides]);
  const fibres = useMemo(() => (large ? muscleMapFibres(sides) : []), [large, sides]);
  const viewBox = side
    ? MUSCLE_MAP_SIDE_VIEWBOX[side]
    : large
      ? CLOSE_VIEWBOX
      : MUSCLE_MAP_COMPACT_VIEWBOX;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      className="size-full"
    >
      <Svg width="100%" height="100%" viewBox={viewBox}>
        <Path d={paths.body} fill={colors["muscle-body"]} />
        <G stroke={colors["muscle-groove"]} strokeWidth={0.4} strokeLinejoin="round">
          <Path d={paths.idle} fill={colors["muscle-idle"]} />
          {paths.secondary !== "" && <Path d={paths.secondary} fill={colors["muscle-secondary"]} />}
          {paths.primary !== "" && <Path d={paths.primary} fill={colors["muscle-primary"]} />}
        </G>
        {fibres.length > 0 && (
          <Defs>
            {fibres.map(({ clip }, i) => (
              <ClipPath key={clip} id={`fibre${i}`}>
                <Path d={clip} />
              </ClipPath>
            ))}
          </Defs>
        )}
        {fibres.map(({ clip, dark, light }, i) => (
          <G key={clip} clipPath={`url(#fibre${i})`} fill="none" strokeWidth={0.2}>
            <Path d={dark} stroke="#000" strokeOpacity={0.2} />
            <Path d={light} stroke="#fff" strokeOpacity={0.16} />
          </G>
        ))}
        {detail && (
          <>
            <Path d={detail.dark} fill="#000" opacity={0.16} />
            <Path d={detail.light} fill="#fff" opacity={0.13} />
            <Path
              d={detail.lines}
              fill="none"
              stroke="#000"
              strokeWidth={0.35}
              strokeLinecap="round"
              opacity={0.35}
            />
          </>
        )}
      </Svg>
    </View>
  );
});

/** The figure at the start of a row, for one exercise. */
export function MuscleThumb({
  exercise: { primaryMuscles, secondaryMuscles },
}: {
  exercise: { primaryMuscles: readonly string[]; secondaryMuscles?: readonly string[] };
}) {
  return (
    <View className="h-12 w-16 overflow-hidden rounded-lg bg-background">
      <MuscleFigure primary={primaryMuscles} secondary={secondaryMuscles} />
    </View>
  );
}

/** What a workout trains, by name. */
export function MuscleTags({ tags }: { tags: readonly string[] }) {
  const t = useTranslations("Muscles");
  const tDay = useTranslations("PlanDay");
  if (tags.length === 0) return null;
  const names = tags.map((tag) => (isMuscle(tag) ? t(tag) : tag));
  return (
    <View
      accessible
      accessibilityLabel={`${tDay("muscles")}: ${names.join(", ")}`}
      className="flex-row flex-wrap gap-1.5"
    >
      {names.map((name) => (
        <MuscleTag key={name} name={name} />
      ))}
    </View>
  );
}

/** A muscle's name with the color it has on the figure. */
export function MuscleTag({ name, secondary = false }: { name: string; secondary?: boolean }) {
  return (
    <View className="flex-row items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-0.5">
      <View
        className={`size-2 rounded-full ${secondary ? "bg-muscle-secondary" : "bg-muscle-primary"}`}
      />
      <Text className="text-sm font-medium text-foreground">{name}</Text>
    </View>
  );
}
