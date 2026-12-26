import { type DurationExercise, estimateDaySeconds, type WorkoutSection } from "@formfuel/shared";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";
import { useColors } from "../colors";
import { Press } from "../press";

/** About how long these exercises take. */
export const minutesOf = (items: readonly DurationExercise[]) =>
  Math.max(1, Math.round(estimateDaySeconds(items) / 60));

/** The colour of a section, beside its name or in a bar. */
export const SECTION_DOT: Record<WorkoutSection, string> = {
  warmup: "bg-set-warmup",
  main: "bg-set-working",
  cooldown: "bg-muted-foreground",
};

/** The colour of a section's name where it stands alone. */
export const SECTION_TEXT: Record<WorkoutSection, string> = {
  warmup: "text-set-warmup",
  main: "text-set-working",
  cooldown: "text-muted-foreground",
};

export function SectionDot({ section }: { section: WorkoutSection }) {
  return <View className={`size-2.5 shrink-0 rounded-full ${SECTION_DOT[section]}`} />;
}

/** A section's name, and how much is in it. As a button it folds the section to its exercises' names. */
export function SectionHeading({
  section,
  items,
  names,
  open = true,
  onToggle,
}: {
  section: WorkoutSection;
  items: readonly DurationExercise[];
  /** Shown while it is folded. */
  names?: string;
  open?: boolean;
  onToggle?: () => void;
}) {
  const t = useTranslations("WorkoutSections");
  const colors = useColors();
  const Icon = open ? ChevronDown : ChevronRight;
  const content = (
    <>
      <View className="flex-row items-center gap-2.5">
        <SectionDot section={section} />
        <Text
          accessibilityRole={onToggle ? undefined : "header"}
          className="flex-1 text-base font-bold text-foreground"
        >
          {t(section)}
        </Text>
        <Text className="text-sm text-muted-foreground">
          {t("meta", { count: items.length, minutes: minutesOf(items) })}
        </Text>
        {onToggle && (
          <Icon size={16} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
        )}
      </View>
      {!open && names && (
        <Text numberOfLines={1} className="pl-5 text-sm text-muted-foreground">
          {names}
        </Text>
      )}
    </>
  );
  const box = "min-h-11 justify-center gap-0.5";
  if (!onToggle) return <View className={box}>{content}</View>;
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      className={`${box} px-1 active:opacity-80`}
    >
      {content}
    </Press>
  );
}

/** Shown when the first exercise of a later section opens. */
export function EnteringSection({
  section,
  count,
  minutes,
}: {
  section: WorkoutSection;
  count: number;
  minutes: number;
}) {
  const t = useTranslations("WorkoutSections");
  return (
    <View className="flex-row flex-wrap items-center gap-x-2 pb-1">
      <SectionDot section={section} />
      <Text className="text-base font-semibold text-foreground">{t("now", { section })}</Text>
      <Text className="text-base text-muted-foreground">
        {t("nextSection", { count, minutes })}
      </Text>
    </View>
  );
}
