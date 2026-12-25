import { router, useFocusEffect } from "expo-router";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import MessageSquare from "lucide-react-native/icons/message-square";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import UserPlus from "lucide-react-native/icons/user-plus";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, AppState, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../components/motion";
import { Press } from "../components/press";
import { Button, IconButton } from "../components/button";
import { useColors } from "../components/colors";
import { Screen } from "../components/screen";
import { Section } from "../components/section";
import { useAccount, useOpenView } from "../lib/account";
import { type InboxItem, timeAgo } from "../lib/inbox";

const ICONS = {
  workoutFinished: Dumbbell,
  painFlag: TriangleAlert,
  note: MessageSquare,
  inviteAccepted: UserPlus,
  workoutsScheduled: CalendarPlus,
};

/** What happened in the last 14 days, newest first. Opening it marks everything read. */
export default function NotificationsScreen() {
  const t = useTranslations("Inbox");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { inbox, me } = useAccount();
  const { data, failed, refresh, markSeen } = inbox;
  // What was read on an earlier visit isn't new, also when the server can't say so.
  const [seenBefore] = useState(inbox.seen);
  const { refresh: refreshMe } = me;
  const [refreshing, setRefreshing] = useState(false);
  /** The newest were asked for, so marking them read can't hide which ones are new. */
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    void refresh().then(() => setAsked(true));
    // A line can be about a view they just got, such as from a new coach.
    void refreshMe();
  }, [refresh, refreshMe]);
  useFocusEffect(
    useCallback(() => {
      // Not what arrives while the phone is locked, nor an older copy.
      if (asked && data && !failed && AppState.currentState === "active") markSeen(data);
    }, [asked, data, failed, markSeen]),
  );

  async function pull() {
    setRefreshing(true);
    await Promise.all([refresh(), refreshMe()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <View className="flex-row items-center gap-1">
        <IconButton
          icon={ChevronLeft}
          label={t("back")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        <Text accessibilityRole="header" className="flex-1 text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
      </View>
      {data && failed && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("earlierCopy")}
        </Text>
      )}
      {!data ? (
        failed ? (
          <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
            <View className="flex-row">
              <Button label={tStates("retry")} disabled={refreshing} onPress={() => void pull()} />
            </View>
          </Section>
        ) : (
          <ActivityIndicator
            accessibilityLabel={tStates("loading")}
            className="py-16"
            size="large"
            color={colors.primary}
          />
        )
      ) : data.items.length === 0 ? (
        <Section title={t("empty")} body={t("emptyBody")} />
      ) : (
        <Enter className="gap-4">
          <Lines items={data.items} seenBefore={seenBefore} />
        </Enter>
      )}
    </Screen>
  );
}

function Lines({ items, seenBefore }: { items: readonly InboxItem[]; seenBefore: string }) {
  const t = useTranslations("Inbox");
  const tProfile = useTranslations("Profile");
  const colors = useColors();
  const openView = useOpenView();
  const { canSwitch } = useAccount();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View className="overflow-hidden rounded-2xl border border-border bg-card">
      {items.map((item, i) => {
        const { kind, view, title } = item;
        const unread = item.unread && item.at > seenBefore;
        const pain = kind === "painFlag";
        const Icon = ICONS[kind];
        const line = t(kind === "workoutFinished" && !title ? "workoutFinishedUntitled" : kind, {
          name: item.personName || t("someone"),
          title: title ?? "",
          count: item.count ?? 0,
        });
        const { unit, count } = timeAgo(item.at, now);
        const time = t(unit, { count });
        // Which view it belongs to, for people who use both.
        const meta = canSwitch
          ? t("meta", { view: tProfile(view === "coach" ? "coachView" : "clientView"), time })
          : time;
        return (
          <Press
            key={item.id}
            accessibilityRole="link"
            accessibilityLabel={t(unread ? "newLine" : "oldLine", { line, meta })}
            onPress={() =>
              view === "coach"
                ? router.navigate({
                    pathname: "/clients/[clientId]",
                    params: { clientId: item.personId },
                  })
                : openView("client")
            }
            className={`min-h-16 flex-row items-center gap-3 px-4 py-3 active:opacity-80 ${
              i > 0 ? "border-t border-border" : ""
            }`}
          >
            <Icon size={22} color={pain ? colors.danger : colors["muted-foreground"]} />
            <View className="flex-1 gap-0.5">
              <Text className={`text-base text-card-foreground ${unread ? "font-semibold" : ""}`}>
                {line}
              </Text>
              <Text className="text-sm text-muted-foreground">{meta}</Text>
            </View>
            {unread && <View className="size-2.5 rounded-full bg-primary" />}
          </Press>
        );
      })}
    </View>
  );
}
