import { router } from "expo-router";
import Heart from "lucide-react-native/icons/heart";
import { Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../press";
import { hitTarget, type RosterClient } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useColors } from "../colors";
import { Ring } from "../week-card";
import { Avatar } from "./avatar";

/** One client in the list: their week, and what needs the coach. Opens their page. */
export function ClientCard({
  client,
  current,
}: {
  client: RosterClient;
  /** False for a copy saved in an earlier week. */
  current: boolean;
}) {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const colors = useColors();
  const { clientId, self, week, lastSessionDate, openPainFlags } = client;
  const { completed, target } = week;
  const name = self ? t("you") : client.name || t("unnamed");
  const hit = current && hitTarget(client);
  return (
    <Press
      accessibilityRole="link"
      onPress={() => router.navigate({ pathname: "/clients/[clientId]", params: { clientId } })}
      className={`flex-row items-center gap-3 rounded-2xl border bg-card p-4 active:opacity-80 md:w-[49%] ${
        openPainFlags > 0 ? "border-danger/50" : "border-border"
      }`}
    >
      <Avatar name={self ? name : (client.name ?? "")} />
      <View className="flex-1 gap-0.5">
        <Text numberOfLines={1} className="text-lg font-semibold text-card-foreground">
          {name}
        </Text>
        {openPainFlags > 0 && (
          <View className="flex-row items-center gap-1.5">
            <Heart size={16} color={colors.danger} />
            <Text className="shrink text-sm font-semibold text-danger">
              {t("activityPain", { count: openPainFlags })}
            </Text>
          </View>
        )}
        {hit && <Text className="text-sm font-semibold text-success">{t("statusTargetHit")}</Text>}
        {current && (
          <Text className="text-sm text-card-foreground">
            {target === null
              ? t("activityWeekNoTarget", { completed })
              : t("activityWeek", { completed, target })}
          </Text>
        )}
        <Text className="text-sm text-muted-foreground">
          {lastSessionDate
            ? t("activityLast", {
                date: format.dateTime(calendarDate(lastSessionDate), {
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }),
              })
            : t("activityNever")}
        </Text>
        {current && (
          <Text className="text-sm text-muted-foreground">
            {t("activityFood", { days: client.foodLogDays })}
          </Text>
        )}
      </View>
      {current && (
        <View accessible={false} aria-hidden>
          <Ring
            still
            share={target ? Math.min(1, completed / target) : completed > 0 ? 1 : 0}
            full={hit}
            label={
              target === null
                ? format.number(completed)
                : t("ringFraction", { done: completed, target })
            }
          />
        </View>
      )}
    </Press>
  );
}
