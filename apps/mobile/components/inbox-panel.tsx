import { router } from "expo-router";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { useAccount, useOpenView } from "../lib/account";
import { type InboxItem, timeAgo } from "../lib/inbox";
import { useNow } from "../lib/use-now";
import { useShortDate } from "./calendar/words";
import { IconButton } from "./button";
import { Press } from "./press";

/** What happened in the last 14 days, newest first, inside the account menu. Seeing it marks it read. */
export function InboxPanel({ onBack, onOpen }: { onBack: () => void; onOpen: () => void }) {
  const t = useTranslations("Inbox");
  const { inbox, me } = useAccount();
  const { data, failed, refresh, markSeen } = inbox;
  // What was read on an earlier visit isn't new, also when the server can't say so.
  const [seenBefore] = useState(inbox.seen);
  const { refresh: refreshMe } = me;
  /** The newest were asked for, so marking them read can't hide which ones are new. */
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    void refresh().then(() => setAsked(true));
    // A line can be about a view they just got, such as from a new coach.
    void refreshMe();
  }, [refresh, refreshMe]);
  useEffect(() => {
    if (asked && data && !failed) markSeen(data);
  }, [asked, data, failed, markSeen]);

  const problem = !data ? t(failed ? "failed" : "loading") : data.items.length === 0 && t("empty");
  return (
    <View className="gap-1">
      <View className="flex-row items-center gap-1">
        <IconButton icon={ChevronLeft} label={t("back")} onPress={onBack} />
        <Text accessibilityRole="header" className="flex-1 text-base font-semibold text-foreground">
          {t("title")}
        </Text>
      </View>
      {problem ? (
        <Text className="px-2 py-6 text-center text-sm text-muted-foreground">{problem}</Text>
      ) : (
        // A newer server can tell of things this version has no words for.
        data?.items
          .filter((item) => t.has(item.kind))
          .map((item) => (
            <Line
              key={item.id}
              item={item}
              isNew={item.unread && item.at > seenBefore}
              onOpen={onOpen}
            />
          ))
      )}
    </View>
  );
}

function Line({ item, isNew, onOpen }: { item: InboxItem; isNew: boolean; onOpen: () => void }) {
  const t = useTranslations("Inbox");
  const tNav = useTranslations("Nav");
  const openView = useOpenView();
  const { canSwitch } = useAccount();
  const shortDate = useShortDate();
  const now = useNow(Infinity, 60_000);
  const { kind, view, title } = item;
  const line = t(kind === "workoutFinished" && !title ? "workoutFinishedUntitled" : kind, {
    name: item.personName || t("someone"),
    title: title ?? "",
    count: item.count ?? 0,
    date: item.date ? shortDate(item.date) : "",
  });
  const { unit, count } = timeAgo(item.at, now);
  const time = t(unit, { count });
  // Which view it belongs to, for people who use both.
  const meta = canSwitch
    ? t("meta", { view: tNav(view === "coach" ? "coachLabel" : "clientLabel"), time })
    : time;
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={t(isNew ? "newLine" : "oldLine", { line, meta })}
      onPress={() => {
        onOpen();
        const { personId: clientId, sessionId } = item;
        // The workout it is about: a finished one, or the one with the note.
        if (sessionId) {
          router.navigate(
            view === "coach"
              ? {
                  pathname: "/clients/[clientId]/workout/[sessionId]",
                  params: { clientId, sessionId },
                }
              : { pathname: "/workouts/[sessionId]", params: { sessionId } },
          );
        } else if (view === "coach") {
          router.navigate({
            // To the calendar for a workout they moved.
            pathname:
              kind === "workoutMoved" ? "/clients/[clientId]/calendar" : "/clients/[clientId]",
            params: { clientId },
          });
        } else openView("client");
      }}
      className="min-h-12 flex-row items-start gap-2.5 rounded-xl px-2 py-2 active:opacity-80"
    >
      <View className={`mt-1.5 size-2 rounded-full ${isNew ? "bg-primary" : ""}`} />
      <View className="flex-1 gap-0.5">
        <Text className={`text-sm text-foreground ${isNew ? "font-semibold" : ""}`}>{line}</Text>
        <Text className="text-xs text-muted-foreground">{meta}</Text>
      </View>
    </Press>
  );
}
