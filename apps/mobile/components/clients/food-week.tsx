import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useFoodWeek } from "../../lib/client-nutrition";
import { calendarDate } from "../../lib/dates";
import { LoadState } from "../calendar/load-state";
import { useFoodWords } from "../nutrition/words";
import { Section } from "../section";

/** The client's last 7 days, newest first: calories logged, or the day's check-in. */
export function FoodWeek({ clientId, today }: { clientId: string; today: string }) {
  const t = useTranslations("CoachNutrition");
  const format = useFormatter();
  const { kcal } = useFoodWords("full");
  const answer = useFoodWeek(clientId, today);
  const days = answer.data;
  const logged = days?.filter((day) => day.kcal !== null || day.checkIn?.result).length ?? 0;
  return (
    <Section title={t("weekHeading")} body={days && t("weekSummary", { days: logged })}>
      {!days && <LoadState answer={answer} error={t("weekFailed")} />}
      {days?.map(({ localDate, kcal: eaten, checkIn }) => {
        const result = checkIn?.result ?? null;
        const has = eaten !== null || result !== null;
        return (
          <View key={localDate} accessible className="min-h-8 flex-row items-center gap-3">
            <Text className="flex-1 text-base text-muted-foreground">
              {format.dateTime(calendarDate(localDate), {
                weekday: "short",
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              })}
            </Text>
            {has && checkIn?.proteinHit && (
              <Text className="text-sm text-primary">{t("weekProteinHit")}</Text>
            )}
            <Text
              className={`text-base ${has ? "font-semibold text-card-foreground" : "text-muted-foreground"}`}
            >
              {eaten !== null ? kcal(eaten) : result ? t(`weekCheckIn_${result}`) : t("weekEmpty")}
            </Text>
          </View>
        );
      })}
    </Section>
  );
}
