import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { useWorkout } from "../../lib/progress";
import { seeReplies } from "../../lib/replies";
import { Button } from "../button";
import { ClientTitle } from "../clients/client-title";
import { useNoteReply } from "../clients/note-reply";
import { useColors } from "../colors";
import { type Notice, NoticeBar } from "../notice-bar";
import { SubPageTitle } from "../page-title";
import { Screen } from "../screen";
import { Section } from "../section";
import { Text } from "../text";
import { WorkoutCard } from "./history";

/** One workout, opened: the sets, the notes on it and the replies. Their own, or a client's. */
export function WorkoutView({
  sessionId,
  client,
}: {
  sessionId: string;
  client?: { clientId: string; name: string };
}) {
  const t = useTranslations("ClientSessions");
  const tProgress = useTranslations("Progress");
  const tStates = useTranslations("States");
  const colors = useColors();
  const { account, me } = useAccount();
  const clientId = client?.clientId ?? account.id;
  const { data, failed, refresh } = useWorkout({ accountId: account.id, clientId }, sessionId);
  const [notice, setNotice] = useState<Notice | null>(null);
  const { review, sheet } = useNoteReply({ clientId, setNotice });
  const [refreshing, setRefreshing] = useState(false);

  const shown = Boolean(data) && !client;
  useEffect(() => {
    if (shown) void seeReplies(account.id, sessionId);
  }, [shown, account.id, sessionId]);

  async function pull() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void pull()}
      footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
    >
      {client ? (
        <ClientTitle {...client} title={t("workoutPage")} />
      ) : (
        <SubPageTitle title={t("workoutPage")} backLabel={tProgress("pageTitle")} to="/progress" />
      )}
      {data ? (
        <View className="w-full max-w-3xl">
          <WorkoutCard
            alone
            workout={data}
            unit={me.data?.unitPreference ?? "kg"}
            review={client && review}
          />
        </View>
      ) : data === null ? (
        <Text className="text-base text-muted-foreground">{t("workoutGone")}</Text>
      ) : failed ? (
        <Section title={t("workoutFailedTitle")} body={t("loadFailedBody")}>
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
      )}
      {sheet}
    </Screen>
  );
}
