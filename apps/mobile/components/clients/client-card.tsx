import { router } from "expo-router";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import Heart from "lucide-react-native/icons/heart";
import Sparkles from "lucide-react-native/icons/sparkles";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { hitTarget, type RosterClient } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useColors } from "../colors";
import { Pill } from "../pill";
import { Press } from "../press";
import { Ring } from "../week-card";
import { Avatar } from "./avatar";
import { useSince } from "./since";

const BAR = { success: "bg-success", danger: "bg-danger", primary: "bg-primary" } as const;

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
  const since = useSince();
  const { me } = useAccount();
  const { clientId, self, week, lastSessionDate, openPainFlags } = client;
  const { completed, target } = week;
  const ownName = self ? me.data?.displayName.trim() : client.name;
  const name = ownName || t(self ? "you" : "unnamed");
  const hit = current && hitTarget(client);
  const flagged = openPainFlags > 0;
  const tone = hit ? "success" : flagged ? "danger" : "primary";
  const last = lastSessionDate
    ? t("activityLast", {
        date: format.dateTime(calendarDate(lastSessionDate), {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        }),
      })
    : t("activityNever");
  return (
    <Press
      accessibilityRole="link"
      onPress={() => router.navigate({ pathname: "/clients/[clientId]", params: { clientId } })}
      className={`grow justify-between gap-4 rounded-2xl border bg-card p-5 active:opacity-80 ${
        self ? "border-primary/35" : "border-border"
      }`}
    >
      <View className="flex-row items-center gap-3">
        <Avatar name={name} tone={tone} />
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              numberOfLines={1}
              className="shrink text-base font-semibold tracking-tight text-card-foreground"
            >
              {name}
            </Text>
            {self && ownName && <Pill small tone="coach" label={t("you")} />}
          </View>
          <Text numberOfLines={1} className="text-sm text-muted-foreground">
            {self ? t("youHint") : since(client.since)}
          </Text>
        </View>
        {current && (
          <View
            accessible
            accessibilityLabel={
              target === null
                ? t("activityWeekNoTarget", { completed })
                : t("activityWeek", { completed, target })
            }
          >
            <Ring
              still
              small
              tone={flagged ? "danger" : "primary"}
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
      </View>
      <View className="gap-2">
        <View className="flex-row flex-wrap gap-1.5">
          {flagged && (
            <Pill
              small
              tone="danger"
              icon={Heart}
              label={t("statusCare", { count: openPainFlags })}
            />
          )}
          {hit && <Pill small tone="success" icon={Sparkles} label={t("statusTargetHit")} />}
          {current && !hit && !flagged && <Pill small label={t("statusInProgress")} />}
        </View>
        <Text className="text-sm text-muted-foreground">
          {current ? t("cardMeta", { last, days: client.foodLogDays }) : last}
        </Text>
      </View>
      <View className="flex-row items-center justify-between gap-3 border-t border-border pt-3">
        <View accessible={false} aria-hidden className="w-30 flex-row gap-1">
          {current &&
            Array.from({ length: Math.min(target ?? 0, 7) }, (_, i) => (
              <View
                key={i}
                className={`h-1.5 flex-1 rounded-full ${i < completed ? BAR[tone] : "bg-surface-raised"}`}
              />
            ))}
        </View>
        <View className="flex-row items-center gap-1">
          <Text className="text-sm font-semibold text-primary">{t("openClient")}</Text>
          <ArrowRight size={16} color={colors.primary} />
        </View>
      </View>
    </Press>
  );
}
