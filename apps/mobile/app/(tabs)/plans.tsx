import { typicalSessionMinutes } from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import Plus from "lucide-react-native/icons/plus";
import { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { Chips } from "../../components/chips";
import { LoadState } from "../../components/calendar/load-state";
import { Field, FieldError, INPUT } from "../../components/field";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { Sheet } from "../../components/sheet";
import { SpokenText } from "../../components/spoken-text";
import { TabHeading } from "../../components/tab-heading";
import { useAccount } from "../../lib/account";
import { createPlan, type PlanClient, type PlanSummary, usePlansPage } from "../../lib/plans";

/** From this many plans on, searching beats scrolling. */
const SEARCH_FROM = 6;

// Not `push`: a second tap would open it twice, each with its own draft.
const openPlan = (planId: string) =>
  router.navigate({ pathname: "/plans/[planId]", params: { planId } });

type Filter = "all" | "live" | "idle";

const inUse = ({ assignees }: PlanSummary) => assignees.length > 0;

/** The coach's plans (PRD §6.1). Adding one to a calendar copies it, so each can be reused. */
export default function PlansScreen() {
  const t = useTranslations("Plans");
  const { inbox } = useAccount();
  const answer = usePlansPage();
  const { data, refresh, renew } = answer;
  const plans = data?.plans;
  const [filter, setFilter] = useState<Filter>("all");
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [naming, setNaming] = useState(false);
  // Also on coming back from a plan, which may have changed.
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const needle = query.trim().toLowerCase();
  const matches = ({ title, days }: PlanSummary) =>
    [title, ...days.map((day) => day.title)].some((text) => text.toLowerCase().includes(needle));
  const live = plans?.filter(inUse) ?? [];
  const shown =
    plans?.filter(
      (plan) =>
        (filter === "all" || inUse(plan) === (filter === "live")) && (!needle || matches(plan)),
    ) ?? [];
  const people = new Set(plans?.flatMap(({ assignees }) => assignees.map(({ id }) => id)));
  const without = data?.clients.filter(({ id, hasPlan }) => !hasPlan && !people.has(id)) ?? [];
  // Gone once they are on a plan.
  const picking = without.find(({ id }) => id === pickFor) ?? null;

  function open(planId: string) {
    if (!picking) return openPlan(planId);
    setPickFor(null);
    router.navigate({
      pathname: "/clients/[clientId]/calendar",
      params: { clientId: picking.id, planId },
    });
  }

  async function pull() {
    setRefreshing(true);
    await Promise.all([refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <>
      <Screen
        inTabs
        refreshing={refreshing}
        onRefresh={() => void pull()}
        footer={
          plans && (
            <View className="flex-row">
              <Button large icon={Plus} label={t("newPlan")} onPress={() => setNaming(true)} />
            </View>
          )
        }
      >
        <TabHeading>
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
            {t("title")}
          </Text>
          {plans && plans.length > 0 && (
            <Text className="text-base text-muted-foreground">
              {t("summary", { plans: plans.length, clients: people.size })}
            </Text>
          )}
        </TabHeading>
        {!plans && <LoadState answer={answer} error={t("loadFailed")} />}
        {plans?.length === 0 && <Section title={t("emptyTitle")} body={t("body")} />}
        {plans && plans.length >= SEARCH_FROM && (
          <TextInput
            accessibilityLabel={t("search")}
            placeholder={t("searchPlaceholder")}
            value={query}
            autoCorrect={false}
            returnKeyType="search"
            onChangeText={setQuery}
            className={INPUT}
          />
        )}
        {plans && plans.length > 0 && (
          <Chips
            label={t("filterLabel")}
            options={[
              { value: "all", label: t("filterAll", { count: plans.length }) },
              { value: "live", label: t("filterLive", { count: live.length }) },
              { value: "idle", label: t("filterIdle", { count: plans.length - live.length }) },
            ]}
            value={filter}
            onChange={setFilter}
          />
        )}
        {plans && plans.length > 0 && without.length > 0 && (
          <PlanNudge
            clients={without}
            picking={picking}
            onPick={(client) => {
              setPickFor(client?.id ?? null);
              if (client && filter === "live") setFilter("all");
            }}
          />
        )}
        {!needle && plans && plans.length > 0 && shown.length === 0 && (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t(filter === "idle" ? "noneIdle" : "noneLive")}
          </Text>
        )}
        {needle !== "" && shown.length === 0 && (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t("noMatches", { query: query.trim() })}
          </Text>
        )}
        <View className="gap-3 md:flex-row md:flex-wrap md:justify-between">
          {shown.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              pickingFor={picking && (picking.displayName || t("unnamed"))}
              onPress={() => open(plan.id)}
            />
          ))}
        </View>
      </Screen>
      {naming && (
        <NewPlanSheet
          // The answer may have been lost: the list tells.
          onFailed={() => void renew()}
          onClose={() => setNaming(false)}
        />
      )}
    </>
  );
}

/** Clients with no plan yet: picking one makes the next plan tapped go on their calendar. */
function PlanNudge({
  clients,
  picking,
  onPick,
}: {
  clients: readonly PlanClient[];
  picking: PlanClient | null;
  onPick: (client: PlanClient | null) => void;
}) {
  const t = useTranslations("Plans");
  const [first] = clients;
  if (!first) return null;
  const name = (picking ?? first).displayName || t("unnamed");
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card py-2 pr-2 pl-4">
      <SpokenText className="flex-1 text-base text-card-foreground">
        {picking
          ? t("nudgePicking", { name })
          : clients.length === 1
            ? t("nudgeOne", { name })
            : t("nudgeMany", { count: clients.length })}
      </SpokenText>
      <Button
        fit
        variant={picking ? "ghost" : "secondary"}
        label={t(picking ? "nudgeCancel" : "nudgePick")}
        onPress={() => onPick(picking ? null : first)}
      />
    </View>
  );
}

function PlanCard({
  plan,
  pickingFor,
  onPress,
}: {
  plan: PlanSummary;
  /** The client a plan is being picked for: tapping then adds it to their calendar. */
  pickingFor: string | null;
  onPress: () => void;
}) {
  const t = useTranslations("Plans");
  const { title, days, weeklyTarget, assignees } = plan;
  const minutes = typicalSessionMinutes(days);
  const facts = [
    t("workoutCount", { count: days.length }),
    ...(weeklyTarget === null ? [] : [t("perWeek", { count: weeklyTarget })]),
    ...(minutes === null ? [] : [t("minutes", { minutes })]),
  ];
  const names = assignees.map((person) =>
    person.isSelf ? t("you") : person.displayName || t("unnamed"),
  );
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      className="gap-1 rounded-2xl border border-border bg-card p-4 active:opacity-80 md:w-[49%]"
    >
      <Text className="text-lg font-semibold text-card-foreground">{title}</Text>
      <Text className="text-sm text-card-foreground">{facts.join(" · ")}</Text>
      {days.length > 0 && (
        <Text numberOfLines={2} className="text-sm text-muted-foreground">
          {days.map((day) => day.title).join(", ")}
        </Text>
      )}
      {names.length > 0 && (
        <Text numberOfLines={1} className="text-sm font-medium text-primary">
          {t("usedBy", { names: names.join(", ") })}
        </Text>
      )}
      {pickingFor !== null && (
        <Text className="pt-1 text-base font-semibold text-primary">
          {t("addFor", { name: pickingFor })}
        </Text>
      )}
    </Pressable>
  );
}

function NewPlanSheet({ onFailed, onClose }: { onFailed: () => void; onClose: () => void }) {
  const t = useTranslations("Plans");
  const { account } = useAccount();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"nameRequired" | "createFailed" | null>(null);

  async function create() {
    const title = name.trim();
    if (busy) return;
    if (!title) return setError("nameRequired");
    setBusy(true);
    setError(null);
    try {
      const planId = await createPlan(account.id, title);
      onClose();
      openPlan(planId);
    } catch {
      setError("createFailed");
      setBusy(false);
      onFailed();
    }
  }

  return (
    <Sheet
      title={t("newPlan")}
      description={t("newBody")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <View className="flex-row">
        <Field
          label={t("name")}
          placeholder={t("namePlaceholder")}
          value={name}
          maxLength={120}
          returnKeyType="done"
          invalid={error === "nameRequired"}
          onChangeText={setName}
          onSubmitEditing={() => void create()}
        />
      </View>
      {error && <FieldError>{t(error)}</FieldError>}
      <View className="flex-row">
        <Button
          label={t(busy ? "creating" : "create")}
          disabled={busy}
          onPress={() => void create()}
        />
      </View>
    </Sheet>
  );
}
