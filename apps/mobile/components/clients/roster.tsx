import {
  byNeed,
  type ClientNeed,
  clientNeed,
  initialsOf,
  toLocalDateString,
} from "@formfuel/shared";
import { router } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import UserPlus from "lucide-react-native/icons/user-plus";
import Users from "lucide-react-native/icons/users";
import { useState } from "react";
import { ActivityIndicator, useWindowDimensions, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useAccount } from "../../lib/account";
import { hitTarget, type RosterClient, type useClients } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useDayWord } from "../../lib/day-word";
import { useToday } from "../../lib/use-today";
import { TWO_PANE_WIDTH } from "../breakpoints";
import { Button } from "../button";
import { useColors } from "../colors";
import { NamePrompt } from "../display-name";
import { EmptyState } from "../empty-state";
import { Grid } from "../grid";
import { MainAction } from "../main-action";
import { GroupLabel, PageTitle } from "../page-title";
import { Pill } from "../pill";
import { Press } from "../press";
import { Section } from "../section";
import { Ring, SUMMARY_CARD, type Tone } from "../summary";
import { Text } from "../text";
import { InviteSheet } from "./invite-sheet";

const tabular = { fontVariant: ["tabular-nums" as const] };

type Open = (clientId: string) => void;

/** Two small cards beside each other need this much; a phone folded shut or with large text has less. */
const TWO_CARDS = 356;

/**
 * The coach's clients (PRD §13): everyone's week together, who needs the coach and why, then
 * everyone else. On a wide screen it stays beside the client that is open.
 */
export function Roster({
  roster: { clients, current, failed, refresh },
  selectedId,
  onOpen = (clientId) => router.navigate({ pathname: "/clients/[clientId]", params: { clientId } }),
}: {
  roster: ReturnType<typeof useClients>;
  selectedId?: string;
  onOpen?: Open;
}) {
  const t = useTranslations("Clients");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const dayWord = useDayWord();
  const colors = useColors();
  const today = useToday();
  const { me } = useAccount();
  const { width, fontScale } = useWindowDimensions();
  const [inviting, setInviting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const self = clients?.find((client) => client.self);
  const others = clients?.filter((client) => !client.self) ?? [];
  // Your own week isn't in the clients' total.
  const done = others.reduce((sum, { week }) => sum + week.completed, 0);
  const target = others.reduce((sum, { week }) => sum + (week.target ?? 0), 0);

  const entries = others.map((client) => ({
    client,
    name: client.name || t("unnamed"),
    // A copy saved in an earlier week can't tell who needs the coach now.
    need: current
      ? clientNeed(
          {
            ...client,
            // Not in a copy saved by an earlier version of the app.
            hasPlan: client.hasPlan !== false,
            since: client.since ? toLocalDateString(new Date(client.since)) : today,
          },
          today,
        )
      : null,
  }));
  const needed = entries
    .flatMap((entry) => (entry.need ? [{ ...entry, need: entry.need }] : []))
    .toSorted((a, b) => byNeed(a.need, b.need));
  const steady = entries.filter((entry) => !entry.need);

  const trained = ({ lastSessionDate }: RosterClient) =>
    lastSessionDate ? t("trained", { day: dayWord(lastSessionDate, today) }) : t("activityNever");
  const needLine = (need: ClientNeed) => {
    if (need.kind === "pain") return t("needPain", { count: need.count });
    if (need.kind === "noPlan") return t("needPlan");
    if (need.kind === "idle")
      return need.days === null ? t("activityNever") : t("needIdle", { days: need.days });
    if (need.lastDate === null) return t("needWorkouts");
    return t(need.kind === "ended" ? "needEnded" : "needEnding", {
      date: format.dateTime(calendarDate(need.lastDate), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    });
  };
  /** Where it is settled; nowhere for a client who only has to train. */
  const needAction = (need: ClientNeed, clientId: string, name: string) => {
    if (need.kind === "pain")
      return {
        text: t("review"),
        label: t("reviewLabel", { name }),
        onPress: () => onOpen(clientId),
      };
    if (need.kind === "idle") return undefined;
    const repeat = need.kind !== "noPlan" && need.lastDate !== null;
    return {
      text: t(repeat ? "repeat" : "addPlan"),
      label: t(repeat ? "repeatLabel" : "addPlanLabel", { name }),
      onPress: () =>
        router.navigate({
          pathname: "/clients/[clientId]/calendar",
          params: { clientId, ...(repeat && { repeat: "1" }) },
        }),
    };
  };
  const ownName = me.data?.displayName.trim();

  async function retry() {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  }

  return (
    <View className="gap-3">
      <PageTitle main title={t("title")}>
        <MainAction icon={UserPlus} label={t("inviteLabel")} onPress={() => setInviting(true)}>
          <Button
            small
            fit
            icon={UserPlus}
            label={t("invite")}
            accessibilityLabel={t("inviteLabel")}
            onPress={() => setInviting(true)}
          />
        </MainAction>
      </PageTitle>
      <NamePrompt />
      {clients && failed && (
        <Text accessibilityLiveRegion="polite" className="px-1 text-sm text-muted-foreground">
          {tStates("savedCopy")}
        </Text>
      )}
      {!clients &&
        (failed ? (
          <Section title={t("loadFailedTitle")} body={t("loadFailed")}>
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
        ))}

      {current && others.length > 0 && (
        <View className={`flex-row items-center gap-5 ${SUMMARY_CARD}`}>
          <View accessible>
            <Ring
              value={target > 0 ? done / target : done > 0 ? 1 : 0}
              tone={target > 0 && done >= target ? "success" : "primary"}
              label={format.number(done)}
              under={target > 0 ? t("ofTarget", { target }) : t("doneLabel")}
            />
          </View>
          <View className="flex-1 gap-3">
            <Text
              accessibilityRole="header"
              className="text-lg leading-6 font-semibold tracking-tight text-card-foreground"
            >
              {t("rosterHeading")}
            </Text>
            <View className="max-w-md flex-row gap-2">
              <Stat
                value={format.number(others.length)}
                label={t("statClients", { count: others.length })}
              />
              <Stat value={format.number(others.filter(hitTarget).length)} label={t("statHit")} />
            </View>
          </View>
        </View>
      )}

      {clients && others.length === 0 && !self && (
        <EmptyState icon={Users} title={t("emptyTitle")} body={t("emptyBody")} />
      )}

      {/* Solo mode: your own week, always first. */}
      {self && (
        <ClientRow
          client={self}
          current={current}
          name={ownName || t("you")}
          badge={ownName ? t("you") : undefined}
          line={current ? trained(self) : t("youHint")}
          selected={selectedId === self.clientId}
          onOpen={onOpen}
        />
      )}

      {needed.length > 0 && (
        <View className="mt-3 gap-2.5">
          <GroupLabel>{t("needHeading", { count: needed.length })}</GroupLabel>
          <Grid tablet={1} desktop={width >= TWO_PANE_WIDTH && !selectedId ? 2 : 1}>
            {needed.map(({ client, name, need }) => (
              <ClientRow
                key={client.clientId}
                client={client}
                current={current}
                name={name}
                line={needLine(need)}
                tone={need.kind === "pain" ? "danger" : "warning"}
                action={needAction(need, client.clientId, name)}
                selected={selectedId === client.clientId}
                onOpen={onOpen}
              />
            ))}
          </Grid>
        </View>
      )}

      {steady.length > 0 && (
        <View className="mt-3 gap-2.5">
          <GroupLabel>
            {current ? t("steadyHeading", { count: steady.length }) : t("listLabel")}
          </GroupLabel>
          <Grid
            phone={width >= TWO_CARDS * Math.max(1, fontScale) ? 2 : 1}
            tablet={3}
            desktop={selectedId ? 2 : width >= TWO_PANE_WIDTH ? 4 : 3}
          >
            {steady.map(({ client, name }) => (
              <ClientCard
                key={client.clientId}
                client={client}
                current={current}
                name={name}
                line={trained(client)}
                selected={selectedId === client.clientId}
                onOpen={onOpen}
              />
            ))}
          </Grid>
        </View>
      )}
      {inviting && <InviteSheet onClose={() => setInviting(false)} />}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View accessible className="flex-1">
      <Text
        style={tabular}
        className="text-2xl leading-7 font-bold tracking-tight text-card-foreground"
      >
        {value}
      </Text>
      <Text className="text-sm text-muted-foreground">{label}</Text>
    </View>
  );
}

/** A client's initials inside the ring of their week. */
function ClientRing({
  client: { week },
  current,
  name,
  tone,
}: {
  client: RosterClient;
  current: boolean;
  name: string;
  tone: Tone;
}) {
  const { completed, target } = week;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Ring
        still
        size={60}
        tone={tone}
        value={!current ? 0 : target ? completed / target : completed > 0 ? 1 : 0}
        label={initialsOf(name)}
      />
    </View>
  );
}

/** The week in words, for the ring that only draws it. */
function useWeekWords() {
  const t = useTranslations("Clients");
  return ({ week: { completed, target } }: RosterClient) =>
    target === null
      ? t("activityWeekNoTarget", { completed })
      : t("activityWeek", { completed, target });
}

/** One client as a line: what they need, and the page that settles it. */
function ClientRow({
  client,
  current,
  name,
  line,
  tone,
  badge,
  action,
  selected,
  onOpen,
}: {
  client: RosterClient;
  current: boolean;
  name: string;
  line: string;
  /** Set when the client needs the coach. */
  tone?: "danger" | "warning";
  badge?: string;
  action?: { text: string; label: string; onPress: () => void };
  selected: boolean;
  onOpen: Open;
}) {
  const colors = useColors();
  const weekWords = useWeekWords();
  return (
    <View
      className={`grow flex-row items-center rounded-4xl border-2 bg-card ${
        selected ? "border-primary" : "border-transparent"
      }`}
    >
      {/* Beside the button, not around it: a screen reader reaches both. */}
      <Press
        accessibilityRole="link"
        accessibilityState={{ selected }}
        accessibilityLabel={[name, badge, line, current && weekWords(client)]
          .filter(Boolean)
          .join(", ")}
        onPress={() => onOpen(client.clientId)}
        className="flex-1 flex-row items-center gap-3.5 rounded-4xl p-3 active:opacity-80"
      >
        <ClientRing client={client} current={current} name={name} tone={tone ?? "primary"} />
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              numberOfLines={2}
              className="shrink text-lg leading-6 font-semibold text-card-foreground"
            >
              {name}
            </Text>
            {badge && <Pill small label={badge} />}
          </View>
          <Text
            className={`text-base ${
              tone === "danger"
                ? "text-danger"
                : tone === "warning"
                  ? "text-warning"
                  : "text-muted-foreground"
            }`}
          >
            {line}
          </Text>
        </View>
        {!action && (
          <ChevronRight
            size={20}
            color={colors["muted-foreground"]}
            style={{ flexShrink: 0, marginRight: 4 }}
          />
        )}
      </Press>
      {action && (
        <View className="pr-3">
          <Button
            fit
            variant="secondary"
            label={action.text}
            accessibilityLabel={action.label}
            onPress={action.onPress}
          />
        </View>
      )}
    </View>
  );
}

/** One client on track, as a small card: their week, when they last trained, and food days. */
function ClientCard({
  client,
  current,
  name,
  line,
  selected,
  onOpen,
}: {
  client: RosterClient;
  current: boolean;
  name: string;
  line: string;
  selected: boolean;
  onOpen: Open;
}) {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const weekWords = useWeekWords();
  const { week, foodLogDays } = client;
  const hit = current && hitTarget(client);
  return (
    <Press
      accessibilityRole="link"
      accessibilityState={{ selected }}
      accessibilityLabel={[
        name,
        line,
        ...(current ? [weekWords(client), t("foodDays", { days: foodLogDays })] : []),
      ].join(", ")}
      onPress={() => onOpen(client.clientId)}
      className={`grow rounded-4xl border-2 bg-card p-3.5 active:opacity-80 ${
        selected ? "border-primary" : "border-transparent"
      }`}
    >
      <View className="flex-row items-center justify-between gap-2">
        <ClientRing
          client={client}
          current={current}
          name={name}
          tone={hit ? "success" : "primary"}
        />
        {current && (
          <View className="shrink items-end">
            <Text
              style={tabular}
              className="text-2xl leading-7 font-bold tracking-tight text-card-foreground"
            >
              {week.target === null
                ? format.number(week.completed)
                : t("ringFraction", { done: week.completed, target: week.target })}
            </Text>
            <Text className={`text-sm ${hit ? "text-success" : "text-muted-foreground"}`}>
              {t(hit ? "statusTargetHit" : "workoutsUnit")}
            </Text>
          </View>
        )}
      </View>
      <Text numberOfLines={1} className="mt-3 text-lg leading-6 font-semibold text-card-foreground">
        {name}
      </Text>
      <Text className="text-base text-muted-foreground">{line}</Text>
      {current && (
        <>
          <View className="mt-3 mb-1.5 flex-row gap-1">
            {Array.from({ length: 7 }, (_, i) => (
              <View
                key={i}
                className={`h-2 flex-1 rounded-full ${
                  i < foodLogDays ? "bg-success" : "bg-surface-raised"
                }`}
              />
            ))}
          </View>
          <Text className="text-sm text-muted-foreground">
            {t("foodDays", { days: foodLogDays })}
          </Text>
        </>
      )}
    </Press>
  );
}
