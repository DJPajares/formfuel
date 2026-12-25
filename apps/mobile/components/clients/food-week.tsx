import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { useFoodWeek } from "../../lib/client-nutrition";
import { calendarDate } from "../../lib/dates";
import { LoadState } from "../calendar/load-state";
import { useFoodWords } from "../nutrition/words";
import { Part } from "../section";

/** The client's last 7 days: calories logged, or the day's check-in. */
export function FoodWeek({ clientId, today }: { clientId: string; today: string }) {
  const t = useTranslations("CoachNutrition");
  const format = useFormatter();
  const { kcal } = useFoodWords("full");
  const answer = useFoodWeek(clientId, today);
  const days = answer.data;
  const logged = days?.filter((day) => day.kcal !== null || day.checkIn?.result).length ?? 0;
  return (
    <Part title={t("weekHeading")} beside={days && t("weekSummary", { days: logged })}>
      {!days && <LoadState answer={answer} error={t("weekFailed")} />}
      {days && (
        <View className="flex-row gap-1.5">
          {days.map(({ localDate, kcal: eaten, checkIn }) => {
            const result = checkIn?.result ?? null;
            const has = eaten !== null || result !== null;
            const said = eaten !== null ? kcal(eaten) : result ? t(`weekCheckIn_${result}`) : null;
            const protein = has && checkIn?.proteinHit ? t("weekProteinHit") : null;
            const day = (weekday: "short" | "long") =>
              format.dateTime(calendarDate(localDate), { weekday, timeZone: "UTC" });
            return (
              <View
                key={localDate}
                accessible
                accessibilityLabel={[day("long"), said ?? t("weekEmpty"), protein]
                  .filter(Boolean)
                  .join(", ")}
                className={`flex-1 items-center gap-1 rounded-lg border border-border px-0.5 py-2 ${
                  has ? "bg-card" : "border-dashed"
                }`}
              >
                <Text numberOfLines={1} className="text-xs text-muted-foreground md:text-sm">
                  {day("short")}
                </Text>
                <Text
                  numberOfLines={1}
                  className={`text-xs font-semibold md:text-sm ${has ? "text-foreground" : "text-muted-foreground"}`}
                >
                  {eaten !== null
                    ? format.number(Math.round(eaten))
                    : result
                      ? t(`weekCheckIn_${result}`)
                      : t("weekNone")}
                </Text>
                {protein && (
                  <Text numberOfLines={1} className="text-xs text-primary">
                    {protein}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}
    </Part>
  );
}
