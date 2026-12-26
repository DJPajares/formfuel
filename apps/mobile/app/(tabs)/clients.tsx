import UserPlus from "lucide-react-native/icons/user-plus";
import Users from "lucide-react-native/icons/users";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { useBeside } from "../../components/breakpoints";
import { Button } from "../../components/button";
import { Chips } from "../../components/chips";
import { ClientCard } from "../../components/clients/client-card";
import { InviteSheet } from "../../components/clients/invite-sheet";
import { useColors } from "../../components/colors";
import { NamePrompt } from "../../components/display-name";
import { EmptyState } from "../../components/empty-state";
import { Hero } from "../../components/glow";
import { Grid } from "../../components/grid";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { Ring } from "../../components/week-card";
import { useAccount } from "../../lib/account";
import { hitTarget, useClients } from "../../lib/clients";

type Filter = "all" | "care" | "hit";

/** The coach's clients and their week (PRD §13): themselves first in solo mode, as on the web. */
export default function ClientsScreen() {
  const t = useTranslations("Clients");
  const tStates = useTranslations("States");
  const tInvite = useTranslations("Invite");
  const format = useFormatter();
  const beside = useBeside();
  const colors = useColors();
  const { inbox } = useAccount();
  const { clients, current, failed, refresh } = useClients();
  const [refreshing, setRefreshing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const others = clients?.filter((client) => !client.self) ?? [];
  const all = clients ?? [];
  const flagged = all.filter((client) => client.openPainFlags > 0);
  const hit = all.filter(hitTarget);
  // With only themselves on the list there is nothing to filter.
  const shown = others.length === 0 || filter === "all" ? all : filter === "care" ? flagged : hit;
  const done = all.reduce((sum, { week }) => sum + week.completed, 0);
  const target = all.reduce((sum, { week }) => sum + (week.target ?? 0), 0);
  const allHit = current && target > 0 && done >= target;

  async function pull() {
    setRefreshing(true);
    await Promise.all([refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <Hero
        tone={allHit ? "celebrate" : "steady"}
        className="gap-4 md:flex-row md:items-center md:p-6"
      >
        <View className="flex-row items-center gap-4 md:flex-share">
          {current && all.length > 0 && (
            <View
              accessible
              accessibilityLabel={
                target > 0
                  ? t("rosterRingLabel", { done, target })
                  : t("rosterRingLabelNoTarget", { done })
              }
            >
              <Ring
                share={target > 0 ? Math.min(1, done / target) : done > 0 ? 1 : 0}
                full={allHit}
                label={target > 0 ? t("ringFraction", { done, target }) : format.number(done)}
              />
            </View>
          )}
          <View className="flex-1 gap-1">
            <Text className="text-sm font-semibold tracking-wider text-primary uppercase">
              {t("rosterEyebrow")}
            </Text>
            <Text
              accessibilityRole="header"
              className="text-2xl font-bold tracking-tight text-card-foreground"
            >
              {t("title")}
            </Text>
            {current && all.length > 0 && (
              <Text className="text-base text-muted-foreground md:text-sm">
                {t("rosterSummary", {
                  clients: all.length,
                  hit: hit.length,
                  care: all.reduce((sum, client) => sum + client.openPainFlags, 0),
                })}
              </Text>
            )}
          </View>
        </View>
        <View className="flex-row">
          <Button
            small
            round
            fit={beside}
            icon={UserPlus}
            label={tInvite("start")}
            onPress={() => setInviting(true)}
          />
        </View>
      </Hero>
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
        <View className="gap-4">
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
          {all.length > 0 && shown.length === 0 && (
            <Section title={t("filterEmptyTitle")} body={t("filterEmptyBody")}>
              <View className="flex-row">
                <Button
                  small
                  fit
                  variant="outline"
                  label={t("filterReset")}
                  onPress={() => setFilter("all")}
                />
              </View>
            </Section>
          )}
          {shown.length > 0 && (
            <Grid desktop={3}>
              {shown.map((client) => (
                <ClientCard key={client.clientId} client={client} current={current} />
              ))}
            </Grid>
          )}
          {others.length === 0 && (
            <EmptyState icon={Users} title={t("emptyTitle")} body={t("emptyBody")} />
          )}
        </View>
      )}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </Screen>
  );
}
