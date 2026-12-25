import { typicalSessionMinutes } from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import Copy from "lucide-react-native/icons/copy";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useCallback, useState } from "react";
import { AccessibilityInfo, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Enter } from "../../components/motion";
import { Press } from "../../components/press";
import { Button, IconButton } from "../../components/button";
import { PickRow } from "../../components/calendar/pick-row";
import { CalendarSheet } from "../../components/plans/calendar-sheet";
import { DeleteSheet } from "../../components/plans/delete-sheet";
import { Chips } from "../../components/chips";
import { LoadState } from "../../components/calendar/load-state";
import { Field, FieldError, INPUT } from "../../components/field";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { Sheet, SheetBody } from "../../components/sheet";
import { SpokenText } from "../../components/spoken-text";
import { TabHeading } from "../../components/tab-heading";
import { useAccount } from "../../lib/account";
import {
  copyPlan,
  createPlan,
  deletePlan,
  type PlanClient,
  type PlanSummary,
  usePlansPage,
} from "../../lib/plans";

/** From this many plans on, searching beats scrolling. */
const SEARCH_FROM = 6;

// Not `push`: a second tap would open it twice, each with its own draft.
const openPlan = (planId: string) =>
  router.navigate({ pathname: "/plans/[planId]", params: { planId } });

type Open =
  | { sheet: "new" }
  /** What can be done with one plan, without opening it. */
  | { sheet: "actions" | "calendar" | "delete"; plan: PlanSummary };

type Filter = "all" | "live" | "idle";

const inUse = ({ assignees }: PlanSummary) => assignees.length > 0;

/** The coach's plans (PRD §6.1). Adding one to a calendar copies it, so each can be reused. */
export default function PlansScreen() {
  const t = useTranslations("Plans");
  const tPlan = useTranslations("Plan");
  const { account, inbox } = useAccount();
  const answer = usePlansPage();
  const { data, refresh, renew } = answer;
  const plans = data?.plans;
  const [filter, setFilter] = useState<Filter>("all");
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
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

  function add(plan: PlanSummary) {
    if (!picking) return setOpen({ sheet: "calendar", plan });
    setPickFor(null);
    router.navigate({
      pathname: "/clients/[clientId]/calendar",
      params: { clientId: picking.id, planId: plan.id },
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
              <Button
                large
                icon={Plus}
                label={t("newPlan")}
                onPress={() => setOpen({ sheet: "new" })}
              />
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
        <Enter
          key={plans ? "loaded" : "loading"}
          className="gap-3 md:flex-row md:flex-wrap md:justify-between"
        >
          {shown.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              pickingFor={picking && (picking.displayName || t("unnamed"))}
              onPress={() => (picking ? add(plan) : openPlan(plan.id))}
              onAdd={() => add(plan)}
              onMore={() => setOpen({ sheet: "actions", plan })}
            />
          ))}
        </Enter>
      </Screen>
      {open?.sheet === "new" && (
        <NewPlanSheet
          plans={plans ?? []}
          // The answer may have been lost: the list tells.
          onFailed={() => void renew()}
          onClose={close}
        />
      )}
      {open?.sheet === "actions" && (
        <PlanActions
          plan={open.plan}
          onAdd={() => {
            close();
            add(open.plan);
          }}
          onDelete={() => setOpen({ sheet: "delete", plan: open.plan })}
          onFailed={() => void renew()}
          onClose={close}
        />
      )}
      {open?.sheet === "calendar" && <CalendarSheet planId={open.plan.id} onClose={close} />}
      {open?.sheet === "delete" && (
        <DeleteSheet
          title={open.plan.title}
          onDelete={async () => {
            await deletePlan(account.id, open.plan.id);
            AccessibilityInfo.announceForAccessibility(
              tPlan("deleted", { title: open.plan.title }),
            );
            close();
            void renew();
          }}
          onClose={close}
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
  onAdd,
  onMore,
}: {
  plan: PlanSummary;
  /** The client a plan is being picked for: tapping then adds it to their calendar. */
  pickingFor: string | null;
  onPress: () => void;
  onAdd: () => void;
  onMore: () => void;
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
    <View className="rounded-2xl border border-border bg-card md:w-[49%]">
      <View className="flex-row items-start">
        <Press
          accessibilityRole="link"
          onPress={onPress}
          className="flex-1 gap-1 py-4 pl-4 active:opacity-80"
        >
          <Text className="text-lg font-semibold text-card-foreground">{title}</Text>
          <Text className="text-sm text-card-foreground">{facts.join(" · ")}</Text>
          {days.length > 0 && (
            <Text numberOfLines={2} className="text-sm text-muted-foreground">
              {days.map((day) => day.title).join(", ")}
            </Text>
          )}
        </Press>
        <View className="p-1">
          <IconButton icon={Ellipsis} label={t("more", { title })} onPress={onMore} />
        </View>
      </View>
      <View className="flex-row items-center gap-3 border-t border-border py-2 pr-2 pl-4">
        <Text
          numberOfLines={1}
          className={`flex-1 text-sm ${names.length > 0 ? "font-medium text-primary" : "text-muted-foreground"}`}
        >
          {names.length > 0 ? t("usedBy", { names: names.join(", ") }) : t("notUsed")}
        </Text>
        <Button
          fit
          variant={pickingFor === null ? "outline" : "primary"}
          icon={CalendarPlus}
          label={pickingFor === null ? t("addToCalendar") : t("addFor", { name: pickingFor })}
          accessibilityLabel={
            pickingFor === null
              ? t("addToCalendarLabel", { title })
              : t("addForLabel", { title, name: pickingFor })
          }
          onPress={onAdd}
        />
      </View>
    </View>
  );
}

/** Copies a plan and opens the copy (PRD §6.1). */
function useCopy(onFailed: () => void, onClose: () => void) {
  const tPlan = useTranslations("Plan");
  const { account } = useAccount();
  const [copying, setCopying] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  async function copy(plan: PlanSummary) {
    setCopying(plan.id);
    setFailed(false);
    try {
      const title = tPlan("copyTitle", { title: plan.title }).slice(0, 120);
      const copyId = await copyPlan(account.id, plan.id, title);
      onClose();
      openPlan(copyId);
    } catch {
      setFailed(true);
      setCopying(null);
      onFailed();
    }
  }
  return { copy, copying, error: failed && <FieldError>{tPlan("duplicateFailed")}</FieldError> };
}

function PlanActions({
  plan,
  onAdd,
  onDelete,
  onFailed,
  onClose,
}: {
  plan: PlanSummary;
  onAdd: () => void;
  onDelete: () => void;
  onFailed: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Plans");
  const tPlan = useTranslations("Plan");
  const { copy, copying, error } = useCopy(onFailed, onClose);
  const busy = copying !== null;
  return (
    <Sheet
      title={plan.title}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <PickRow icon={CalendarPlus} title={t("addToCalendar")} disabled={busy} onPress={onAdd} />
        <PickRow
          icon={Copy}
          title={t(busy ? "copying" : "duplicate")}
          disabled={busy}
          onPress={() => void copy(plan)}
        />
        <PickRow icon={Trash2} title={tPlan("delete")} disabled={busy} onPress={onDelete} />
      </SheetBody>
      {error}
    </Sheet>
  );
}

function NewPlanSheet({
  plans,
  onFailed,
  onClose,
}: {
  plans: readonly PlanSummary[];
  onFailed: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Plans");
  const { account } = useAccount();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const { copy, copying, error: copyError } = useCopy(onFailed, onClose);
  const busy = creating || copying !== null;
  const [error, setError] = useState<"nameRequired" | "createFailed" | null>(null);

  async function create() {
    const title = name.trim();
    if (busy) return;
    if (!title) return setError("nameRequired");
    setCreating(true);
    setError(null);
    try {
      const planId = await createPlan(account.id, title);
      onClose();
      openPlan(planId);
    } catch {
      setError("createFailed");
      setCreating(false);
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
          label={t(creating ? "creating" : "create")}
          disabled={busy}
          onPress={() => void create()}
        />
      </View>
      {plans.length > 0 && (
        <>
          <Text accessibilityRole="header" className="text-sm font-semibold text-muted-foreground">
            {t("copyHeading")}
          </Text>
          <SheetBody>
            {plans.map((plan) => (
              <PickRow
                key={plan.id}
                icon={Copy}
                title={plan.title}
                detail={copying === plan.id ? t("copying") : undefined}
                accessibilityLabel={t("copyLabel", { title: plan.title })}
                disabled={busy}
                onPress={() => void copy(plan)}
              />
            ))}
          </SheetBody>
          {copyError}
        </>
      )}
    </Sheet>
  );
}
