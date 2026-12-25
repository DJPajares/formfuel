import UserPlus from "lucide-react-native/icons/user-plus";
import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../../components/motion";
import { Button } from "../../components/button";
import { Chips } from "../../components/chips";
import { ClientCard } from "../../components/clients/client-card";
import { InviteSheet } from "../../components/clients/invite-sheet";
import { useColors } from "../../components/colors";
import { NamePrompt } from "../../components/display-name";
import { TabHeading } from "../../components/tab-heading";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { useAccount } from "../../lib/account";
import { hitTarget, useClients } from "../../lib/clients";

type Filter = "all" | "care" | "hit";

/** The coach's clients and their week (PRD §13), those with a pain flag to review first. */
export default function ClientsScreen() {
  const t = useTranslations("Clients");
  const tStates = useTranslations("States");
  const tInvite = useTranslations("Invite");
  const colors = useColors();
  const { inbox } = useAccount();
  const { clients, current, failed, refresh } = useClients();
  const [refreshing, setRefreshing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const others = clients?.filter((client) => !client.self) ?? [];
  const flagged = clients?.filter((client) => client.openPainFlags > 0) ?? [];
  const calm = clients?.filter((client) => client.openPainFlags === 0) ?? [];
  const hit = clients?.filter(hitTarget) ?? [];
  // With only themselves on the list there is nothing to filter.
  const shown =
    others.length === 0 || filter === "all"
      ? [...flagged, ...calm]
      : filter === "care"
        ? flagged
        : hit;

  async function pull() {
    setRefreshing(true);
    await Promise.all([refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen inTabs refreshing={refreshing} onRefresh={() => void pull()}>
      <TabHeading>
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
        {current && others.length > 0 && (
          <Text className="text-base text-muted-foreground">
            {t("rosterSummary", {
              clients: others.length,
              hit: others.filter(hitTarget).length,
              care: others.reduce((sum, client) => sum + client.openPainFlags, 0),
            })}
          </Text>
        )}
      </TabHeading>
      <NamePrompt />
      {clients && failed && (
        <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
          {tStates("savedCopy")}
        </Text>
      )}
      {!clients ? (
        failed ? (
          <Section title={t("loadFailedTitle")} body={t("loadFailed")}>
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
      ) : (
        <Enter className="gap-4">
          {others.length > 0 && (
            <Chips
              label={t("filterLabel")}
              options={[
                { value: "all", label: t("filterAll", { count: clients.length }) },
                { value: "care", label: t("filterCare", { count: flagged.length }) },
                { value: "hit", label: t("filterHit", { count: hit.length }) },
              ]}
              value={filter}
              onChange={setFilter}
            />
          )}
          {others.length > 0 && shown.length === 0 && (
            <Section title={t("filterEmptyTitle")} body={t("filterEmptyBody")} />
          )}
          {shown.length > 0 && (
            <View className="gap-3 md:flex-row md:flex-wrap md:justify-between">
              {shown.map((client) => (
                <ClientCard key={client.clientId} client={client} current={current} />
              ))}
            </View>
          )}
          {others.length === 0 && <Section title={t("emptyTitle")} body={t("emptyBody")} />}
          <View className="flex-row">
            <Button
              variant={others.length === 0 ? "primary" : "secondary"}
              icon={UserPlus}
              label={tInvite("start")}
              onPress={() => setInviting(true)}
            />
          </View>
        </Enter>
      )}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </Screen>
  );
}
