import type { WorkoutSection } from "@formfuel/shared";
import { View } from "react-native";
import { Text } from "../text";
import { useTranslations } from "use-intl";

const DOT: Record<WorkoutSection, string> = {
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
  return <View className={`size-2.5 shrink-0 rounded-full ${DOT[section]}`} />;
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
    <View className="flex-row items-center gap-3 rounded-2xl bg-surface-raised p-3.5">
      <SectionDot section={section} />
      <View className="flex-1">
        <Text className="text-base font-bold text-foreground">{t("now", { section })}</Text>
        <Text className="text-sm text-muted-foreground">
          {t("nextSection", { count, minutes })}
        </Text>
      </View>
    </View>
  );
}
