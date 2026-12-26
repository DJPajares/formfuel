import { weekOf } from "@formfuel/shared";
import { router, useLocalSearchParams } from "expo-router";
import Settings2 from "lucide-react-native/icons/settings-2";
import { type Ref, useImperativeHandle, useRef, useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { useTranslations } from "use-intl";
import { TWO_PANE_WIDTH } from "../../../components/breakpoints";
import { Button, IconButton } from "../../../components/button";
import {
  FoodCard,
  PlanCard,
  WeekCard,
  WorkoutsCard,
} from "../../../components/clients/client-cards";
import { EndCoachingSheet } from "../../../components/clients/end-coaching";
import { PainFlags } from "../../../components/clients/pain-flags";
import { Roster } from "../../../components/clients/roster";
import { useColors } from "../../../components/colors";
import { SubPageTitle } from "../../../components/page-title";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { Text } from "../../../components/text";
import { useAccount } from "../../../lib/account";
import { savedClient, useClient, useClients } from "../../../lib/clients";
import { useToday } from "../../../lib/use-today";

type Refresh = { refresh: () => Promise<void> };

/**
 * One client for their coach (PRD §13): a pain flag first, then their week, plan, food and workouts.
 * On a wide screen the list of clients stays beside them.
 */
export default function ClientScreen() {
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  const wide = useWindowDimensions().width >= TWO_PANE_WIDTH;
  const [refreshing, setRefreshing] = useState(false);
  const client = useRef<Refresh>(null);
  const list = useRef<Refresh>(null);

  async function pull() {
    setRefreshing(true);
    await Promise.all([client.current?.refresh(), list.current?.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={() => void pull()}>
      <View className={wide ? "flex-row items-start gap-8" : ""}>
        {wide && (
          <View key="list" className="w-[45%]">
            <List ref={list} clientId={clientId} />
          </View>
        )}
        <View key="client" className={wide ? "flex-share" : "w-full"}>
          <Client
            key={clientId}
            ref={client}
            clientId={clientId}
            beside={wide}
            onReviewed={() => void list.current?.refresh()}
          />
        </View>
      </View>
    </Screen>
  );
}

/** The list beside the client: picking another one shows them in place. */
function List({ clientId, ref }: { clientId: string; ref: Ref<Refresh> }) {
  const roster = useClients();
  useImperativeHandle(ref, () => ({ refresh: roster.refresh }), [roster.refresh]);
  return (
    <Roster
      roster={roster}
      selectedId={clientId}
      onOpen={(next) => router.setParams({ clientId: next })}
    />
  );
}

function Client({
  clientId,
  beside,
  onReviewed,
  ref,
}: {
  clientId: string;
  /** The list is beside them. */
  beside: boolean;
  onReviewed: () => void;
  ref: Ref<Refresh>;
}) {
  const t = useTranslations("ClientHub");
  const tClients = useTranslations("Clients");
  const tStates = useTranslations("States");
  const colors = useColors();
  const today = useToday();
  const { account, me } = useAccount();
  const { data, failed, flags, acknowledge, refresh } = useClient(clientId);
  useImperativeHandle(ref, () => ({ refresh }), [refresh]);
  const [retrying, setRetrying] = useState(false);
  const [coaching, setCoaching] = useState(false);
  const self = clientId === account.id;
  // The list's copy names them while their page loads.
  const known = data === null ? null : (data ?? savedClient(account.id, clientId));
  const name = self
    ? me.data?.displayName.trim() || tClients("you")
    : known?.name || (known ? tClients("unnamed") : "");

  // A page left open past midnight without a connection can't speak for today.
  const fresh = data?.date === today;
  const page = { clientId, self, today, fresh };

  async function retry() {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  }

  return (
    <View className="gap-3">
      <SubPageTitle title={name} back={!beside} backLabel={tClients("back")} to="/clients">
        {data && !self && (
          <IconButton
            icon={Settings2}
            variant="secondary"
            label={t("coachingHeading")}
            onPress={() => setCoaching(true)}
          />
        )}
      </SubPageTitle>
      {data && failed && (
        <Text accessibilityLiveRegion="polite" className="px-1 text-sm text-muted-foreground">
          {tStates("earlierCopy")}
        </Text>
      )}
      {data === null ? (
        <Text className="text-base text-muted-foreground">{tClients("notFound")}</Text>
      ) : data ? (
        <>
          <PainFlags
            newest
            flags={flags}
            acknowledge={async (noteId) => {
              await acknowledge(noteId);
              onReviewed();
            }}
            onChangePlan={() =>
              router.navigate({ pathname: "/clients/[clientId]/calendar", params: { clientId } })
            }
          />
          {data.week.weekStart === weekOf(today).start && <WeekCard client={data} {...page} />}
          <PlanCard client={data} {...page} />
          <View className="flex-row gap-3">
            <FoodCard client={data} {...page} />
            <WorkoutsCard clientId={clientId} today={today} />
          </View>
        </>
      ) : failed ? (
        <Section title={t("loadFailedTitle")} body={t("loadFailedBody")}>
          <View className="flex-row">
            <Button label={tStates("retry")} disabled={retrying} onPress={() => void retry()} />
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
      {coaching && (
        <EndCoachingSheet
          clientId={clientId}
          name={name}
          since={known?.since ?? null}
          onClose={() => setCoaching(false)}
        />
      )}
    </View>
  );
}
