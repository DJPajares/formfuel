import { typicalSessionMinutes } from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import Plus from "lucide-react-native/icons/plus";
import { useCallback, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { LoadState } from "../../components/calendar/load-state";
import { Field, FieldError, INPUT } from "../../components/field";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { Sheet } from "../../components/sheet";
import { TabHeading } from "../../components/tab-heading";
import { useAccount } from "../../lib/account";
import { createPlan, type PlanSummary, usePlans } from "../../lib/plans";

/** From this many plans on, searching beats scrolling. */
const SEARCH_FROM = 6;

// Not `push`: a second tap would open it twice, each with its own draft.
const openPlan = (planId: string) =>
  router.navigate({ pathname: "/plans/[planId]", params: { planId } });

/** The coach's plans (PRD §6.1). Adding one to a calendar copies it, so each can be reused. */
export default function PlansScreen() {
  const t = useTranslations("Plans");
  const { inbox } = useAccount();
  const answer = usePlans();
  const { data: plans, refresh, renew } = answer;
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
  const shown = plans?.filter((plan) => !needle || matches(plan)) ?? [];
  const people = new Set(plans?.flatMap(({ assignees }) => assignees.map(({ id }) => id)));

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
        {needle !== "" && shown.length === 0 && (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t("noMatches", { query: query.trim() })}
          </Text>
        )}
        <View className="gap-3 md:flex-row md:flex-wrap md:justify-between">
          {shown.map((plan) => (
            <PlanCard key={plan.id} plan={plan} />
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

function PlanCard({ plan }: { plan: PlanSummary }) {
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
      onPress={() => openPlan(plan.id)}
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
