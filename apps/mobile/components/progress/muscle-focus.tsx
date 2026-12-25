import { isMuscle } from "@formfuel/shared";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import type { ClientProgress } from "../../lib/progress";
import { MuscleFigure } from "../muscle-figure";
import { Section } from "../section";

const SHOWN = 6;

/** This week's working sets for each main muscle. */
export function MuscleFocus({ muscles }: { muscles: ClientProgress["muscleSetsThisWeek"] }) {
  const t = useTranslations("Progress");
  const tMuscle = useTranslations("Muscles");
  const top = muscles.slice(0, SHOWN);
  const most = Math.max(1, ...top.map(({ sets }) => sets));
  return (
    <Section title={t("muscleHeading")} body={t("muscleSubtitle")}>
      {top.length === 0 && (
        <Text className="text-base text-muted-foreground">{t("muscleEmpty")}</Text>
      )}
      {top.length > 0 && (
        <View className="flex-row items-center gap-4">
          <View className="h-[72px] w-24">
            <MuscleFigure primary={muscles.map(({ muscle }) => muscle)} />
          </View>
          <View className="flex-1 gap-3">
            {top.map(({ muscle, sets }) => (
              <View key={muscle} accessible className="gap-1.5">
                <View className="flex-row justify-between gap-2">
                  <Text className="shrink text-base font-medium text-card-foreground">
                    {isMuscle(muscle) ? tMuscle(muscle) : muscle}
                  </Text>
                  <Text className="text-base text-muted-foreground">
                    {t("setsCount", { count: sets })}
                  </Text>
                </View>
                <View className="h-2 overflow-hidden rounded-full bg-surface-raised">
                  <View
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.max(12, (sets / most) * 100)}%` }}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </Section>
  );
}
