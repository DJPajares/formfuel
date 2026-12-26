import { isMuscle } from "@formfuel/shared";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import type { ClientProgress } from "../../lib/progress";
import { Grid } from "../grid";
import { MuscleFigure } from "../muscle-figure";
import { CardHeading, MeterBar, SUMMARY_CARD } from "../summary";
import { Text } from "../text";

const SHOWN = 6;

/** This week's working sets for each main muscle, under the body they work. */
export function MuscleFocus({ muscles }: { muscles: ClientProgress["muscleSetsThisWeek"] }) {
  const t = useTranslations("Progress");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const top = muscles.slice(0, SHOWN);
  const most = Math.max(1, ...top.map(({ sets }) => sets));
  return (
    <View className={`gap-4 md:p-6 lg:grow ${SUMMARY_CARD}`}>
      <CardHeading title={t("muscleHeading")} note={top.length > 0 ? t("muscleSubtitle") : null} />
      {top.length === 0 ? (
        <Text className="text-base text-muted-foreground">{t("muscleEmpty")}</Text>
      ) : (
        <>
          <View className="h-[214px] w-[232px] self-center md:h-[251px] md:w-[272px]">
            <MuscleFigure large primary={muscles.map(({ muscle }) => muscle)} />
          </View>
          <Grid phone={2}>
            {top.map(({ muscle, sets }) => (
              <MeterBar
                key={muscle}
                label={isMuscle(muscle) ? tMuscle(muscle) : muscle}
                note={format.number(sets)}
                value={sets / most}
              />
            ))}
          </Grid>
        </>
      )}
    </View>
  );
}
