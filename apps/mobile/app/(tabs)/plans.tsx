import { typicalSessionMinutes } from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import Copy from "lucide-react-native/icons/copy";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useCallback, useState } from "react";
import { AccessibilityInfo, View } from "react-native";
import { Text } from "../../components/text";
import { useFormatter, useTranslations } from "use-intl";
import { Press } from "../../components/press";
import { useBeside } from "../../components/breakpoints";
import { Button } from "../../components/button";
import { PickRow } from "../../components/calendar/pick-row";
import { CalendarSheet } from "../../components/plans/calendar-sheet";
import { DeleteSheet } from "../../components/plans/delete-sheet";
import { Avatar } from "../../components/clients/avatar";
import { Grid } from "../../components/grid";
import { MoreMenu } from "../../components/more-menu";
import { SearchField } from "../../components/search-field";
import { LoadState } from "../../components/calendar/load-state";
import { Field, FieldError } from "../../components/field";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { Sheet, SheetBody } from "../../components/sheet";
import { SpokenText } from "../../components/spoken-text";
import { useAccount } from "../../lib/account";
import {
  copyPlan,
  createPlan,
  deletePlan,
  type PlanClient,
  type PlanSummary,
  usePlansPage,
} from "../../lib/plans";

// Not `push`: a second tap would open it twice, each with its own draft.
const openPlan = (planId: string) =>
  router.navigate({ pathname: "/plans/[planId]", params: { planId } });

type Open = { sheet: "new" } | { sheet: "calendar" | "delete"; plan: PlanSummary };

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
  const beside = useBeside();
  const { copy, copying, error: copyError } = useCopy(() => void renew(), close);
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

  const hasPlans = plans !== undefined && plans.length > 0;
  const newPlan = (
    <Button small fit icon={Plus} label={t("newPlan")} onPress={() => setOpen({ sheet: "new" })} />
  );

  async function pull() {
    setRefreshing(true);
    await Promise.all([refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <>
      <Screen refreshing={refreshing} onRefresh={() => void pull()}>
        <View className="gap-3 md:flex-row md:items-end md:gap-4">
          <View className="flex-row items-end gap-3 md:flex-share">
            <View className="flex-1">
              <Text
                accessibilityRole="header"
                className="text-3xl font-extrabold tracking-tight text-foreground md:text-4xl"
              >
                {t("title")}
              </Text>
              {plans && (
                <Text className="mt-1.5 text-base text-muted-foreground">
                  {t("summary", { plans: plans.length, clients: people.size })}
                </Text>
              )}
            </View>
            {hasPlans && !beside && newPlan}
          </View>
          {hasPlans && (
            <View className="flex-row md:w-80">
              <SearchField
                label={t("search")}
                placeholder={t("searchPlaceholder")}
                value={query}
                onChange={setQuery}
              />
            </View>
          )}
          {hasPlans && beside && newPlan}
        </View>
        {!plans && <LoadState answer={answer} error={t("loadFailed")} />}
        {plans?.length === 0 && (
          <Section title={t("emptyTitle")} body={t("body")}>
            <View className="flex-row">
              <Button
                fit
                icon={Plus}
                label={t("emptyAction")}
                onPress={() => setOpen({ sheet: "new" })}
              />
            </View>
          </Section>
        )}
        {hasPlans && (
          <View className="gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Filters
              counts={{ all: plans.length, live: live.length, idle: plans.length - live.length }}
              value={filter}
              onChange={setFilter}
            />
            {without.length > 0 && (
              <PlanNudge
                clients={without}
                picking={picking}
                onPick={(client) => {
                  setPickFor(client?.id ?? null);
                  if (client && filter === "live") setFilter("all");
                }}
              />
            )}
          </View>
        )}
        {!needle && hasPlans && shown.length === 0 && (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t(filter === "idle" ? "noneIdle" : "noneLive")}
          </Text>
        )}
        {needle !== "" && shown.length === 0 && (
          <Text accessibilityLiveRegion="polite" className="text-base text-muted-foreground">
            {t("noMatches", { query: query.trim() })}
          </Text>
        )}
        <Grid tablet={1} desktop={2}>
          {shown.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              pickingFor={picking && (picking.displayName || t("unnamed"))}
              onPress={() => (picking ? add(plan) : openPlan(plan.id))}
              onAdd={() => add(plan)}
              onDuplicate={() => void copy(plan)}
              copying={copying !== null}
              onDelete={() => setOpen({ sheet: "delete", plan })}
            />
          ))}
        </Grid>
        {copyError}
      </Screen>
      {open?.sheet === "new" && (
        <NewPlanSheet
          plans={plans ?? []}
          // The answer may have been lost: the list tells.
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
    <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card p-2 lg:max-w-xl lg:shrink">
      <Avatar name={(picking ?? first).displayName} id={(picking ?? first).id} small />
      <SpokenText className="flex-1 text-base text-card-foreground md:text-sm">
        {picking
          ? t("nudgePickingBody", { name })
          : clients.length === 1
            ? t("nudgeOne", { name })
            : t("nudgeMany", { count: clients.length })}
      </SpokenText>
      <Button
        small
        fit
        variant={picking ? "ghost" : "secondary"}
        label={t(picking ? "nudgeCancel" : "nudgePick")}
        onPress={() => onPick(picking ? null : first)}
      />
    </View>
  );
}

const FILTERS = ["all", "live", "idle"] as const;

function Filters({
  counts,
  value,
  onChange,
}: {
  counts: Record<Filter, number>;
  value: Filter;
  onChange: (value: Filter) => void;
}) {
  const t = useTranslations("Plans");
  const format = useFormatter();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("filterLabel")}
      className="flex-row gap-1 self-start rounded-xl border border-border bg-surface-raised/60 p-1"
    >
      {FILTERS.map((id) => {
        const on = id === value;
        return (
          <Press
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => onChange(id)}
            className={`h-11 flex-row items-center gap-2 rounded-lg px-3 active:opacity-80 ${on ? "bg-card" : ""}`}
          >
            <Text
              className={`text-sm font-semibold ${on ? "text-foreground" : "text-muted-foreground"}`}
            >
              {t(`filter_${id}`)}
            </Text>
            <Text className="text-sm text-muted-foreground">{format.number(counts[id])}</Text>
          </Press>
        );
      })}
    </View>
  );
}

/** One plan: its workouts, how often and how long, and who uses it. */
function PlanCard({
  plan,
  pickingFor,
  copying,
  onPress,
  onAdd,
  onDuplicate,
  onDelete,
}: {
  plan: PlanSummary;
  /** The client a plan is being picked for: tapping then adds it to their calendar. */
  pickingFor: string | null;
  copying: boolean;
  onPress: () => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations("Plans");
  const format = useFormatter();
  const { title, days, weeklyTarget, assignees } = plan;
  const minutes = typicalSessionMinutes(days);
  const names = assignees.map((person) =>
    person.isSelf ? t("you") : person.displayName || t("unnamed"),
  );
  const [first = "", second = ""] = names;
  const who =
    names.length === 0
      ? t("notUsed")
      : names.length === 1
        ? first
        : names.length === 2
          ? t("whoTwo", { first, second })
          : t("whoMore", { first, second, count: names.length - 2 });
  return (
    <View className="grow rounded-2xl border border-border bg-card">
      <Press
        accessibilityRole="link"
        onPress={onPress}
        className="grow gap-3 p-4 pb-3 active:opacity-80 md:p-5 md:pb-3"
      >
        <View className="pr-10">
          <Text className="text-lg font-bold tracking-tight text-card-foreground">{title}</Text>
          <Text className="mt-1 text-sm text-muted-foreground">
            {t("cardMetaEdited", {
              days: days.length,
              when: format.dateTime(new Date(plan.updatedAt), {
                month: "short",
                day: "numeric",
                timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
              }),
            })}
          </Text>
        </View>
        {days.length > 0 && (
          <Text numberOfLines={2} className="text-sm leading-relaxed text-card-foreground">
            {days.map((day) => day.title || t("untitledDay")).join(", ")}
          </Text>
        )}
        {(weeklyTarget !== null || minutes !== null) && (
          <View className="flex-row flex-wrap gap-1.5">
            {weeklyTarget !== null && <Fact>{t("perWeek", { count: weeklyTarget })}</Fact>}
            {minutes !== null && <Fact>{t("minutes", { minutes })}</Fact>}
          </View>
        )}
      </Press>
      <View className="absolute top-1 right-1">
        <MoreMenu
          label={t("more", { title })}
          items={[
            { icon: Copy, label: t("duplicate"), disabled: copying, onPress: onDuplicate },
            { icon: Trash2, label: t("menuDelete"), danger: true, onPress: onDelete },
          ]}
        />
      </View>
      <View className="mx-4 flex-row items-center gap-2.5 border-t border-border py-3 md:mx-5">
        {assignees.length > 0 && (
          <View className="flex-row">
            {assignees.slice(0, 3).map(({ id, displayName, isSelf }, i) => (
              <View key={id} className={i > 0 ? "-ml-2" : ""}>
                <Avatar name={displayName} id={id} self={isSelf} small />
              </View>
            ))}
          </View>
        )}
        <Text
          numberOfLines={1}
          className={`flex-1 text-sm ${names.length > 0 ? "font-medium text-card-foreground" : "text-muted-foreground"}`}
        >
          {who}
        </Text>
        <Button
          small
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

function Fact({ children }: { children: string }) {
  return (
    <View className="h-7 justify-center rounded-full bg-surface-raised px-2.5">
      <Text className="text-sm font-semibold text-foreground">{children}</Text>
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
