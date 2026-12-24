import { uuidv7 } from "@formfuel/shared";
import Dumbbell from "lucide-react-native/icons/dumbbell";
import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { type NewEntry, type Outcome, useCalendarWorkouts, usePlanDays } from "../../lib/calendar";
import { usePlans } from "../../lib/plans";
import { Button } from "../button";
import { Field, FieldError, INPUT } from "../field";
import { Sheet, SheetBody } from "../sheet";
import { LoadState } from "./load-state";
import { PickRow } from "./pick-row";
import { useShortDate } from "./words";

/** Past this many workouts on the calendar, a filter helps to find one. */
const FILTER_MIN = 8;

type Pick = { dayId: string } | { title: string };

/** One session on a date: a new one, one already on the calendar, or a workout of a plan. */
export function AddSessionSheet({
  clientId,
  date,
  onAdd,
  onClose,
}: {
  clientId: string;
  date: string;
  onAdd: (entry: NewEntry) => Promise<Outcome>;
  onClose: () => void;
}) {
  const t = useTranslations("Calendar");
  const shortDate = useShortDate();
  const workouts = useCalendarWorkouts(clientId);
  const plans = usePlans();
  const usable = plans.data?.filter(({ dayCount }) => dayCount > 0);
  const [title, setTitle] = useState("");
  const [filter, setFilter] = useState("");
  const [openPlan, setOpenPlan] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id for each choice, so a retry after a lost answer never adds it twice.
  const ids = useRef(new Map<string, string>());

  async function add(pick: Pick, key: string) {
    const id = ids.current.get(key) ?? uuidv7();
    ids.current.set(key, id);
    setBusy(true);
    setError(null);
    const outcome = await onAdd({ id, localDate: date, ...pick });
    setBusy(false);
    if (outcome !== "ok")
      setError(t(outcome === "full" || outcome === "refused" ? outcome : "addFailed"));
  }

  const newTitle = title.trim();
  const addNew = () => void add({ title: newTitle }, `new:${newTitle}`);

  const onCalendar = workouts.data ?? [];
  const query = filter.trim().toLowerCase();
  const shown = onCalendar.filter((workout) => workout.title.toLowerCase().includes(query));
  return (
    <Sheet
      title={t("addTitle", { date: shortDate(date) })}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        <View className="flex-row items-end gap-3">
          <Field
            label={t("newSession")}
            placeholder={t("newSessionPlaceholder")}
            value={title}
            maxLength={120}
            returnKeyType="done"
            onChangeText={setTitle}
            onSubmitEditing={() => {
              if (newTitle && !busy) addNew();
            }}
          />
          <View className="flex-row">
            <Button
              label={t(busy ? "filling" : "add")}
              disabled={busy || !newTitle}
              onPress={addNew}
            />
          </View>
        </View>
        <Text className="text-sm text-muted-foreground">{t("newSessionHint")}</Text>
        {onCalendar.length > 0 && (
          <View className="gap-2">
            <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">
              {t("onCalendar")}
            </Text>
            {onCalendar.length > FILTER_MIN && (
              <TextInput
                accessibilityLabel={t("filter")}
                placeholder={t("filter")}
                value={filter}
                onChangeText={setFilter}
                className={INPUT}
              />
            )}
            {shown.length === 0 && (
              <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
                {t("noMatch")}
              </Text>
            )}
            {shown.map((workout) => (
              <PickRow
                key={workout.dayId}
                icon={Dumbbell}
                title={workout.title}
                detail={workout.next ? t("nextOn", { date: shortDate(workout.next) }) : undefined}
                disabled={busy}
                // By title: once it is added, the calendar may name the new copy instead.
                onPress={() => void add({ dayId: workout.dayId }, `calendar:${workout.title}`)}
              />
            ))}
          </View>
        )}
        <View className="gap-2">
          <Text accessibilityRole="header" className="text-sm font-semibold text-foreground">
            {t("fromPlan")}
          </Text>
          {!usable ? (
            <LoadState answer={plans} error={t("plansFailed")} />
          ) : usable.length === 0 ? (
            <Text className="text-sm text-muted-foreground">{t("noPlans")}</Text>
          ) : (
            usable.map((plan) => {
              const open = plan.id === openPlan;
              return (
                <View key={plan.id} className="gap-2">
                  <PickRow
                    title={plan.title}
                    detail={t("workoutCount", { count: plan.dayCount })}
                    expanded={open}
                    onPress={() => setOpenPlan(open ? null : plan.id)}
                  />
                  {open && (
                    <PlanDays
                      planId={plan.id}
                      busy={busy}
                      onPick={(dayId) => void add({ dayId }, dayId)}
                    />
                  )}
                </View>
              );
            })
          )}
        </View>
      </SheetBody>
      {error && <FieldError>{error}</FieldError>}
    </Sheet>
  );
}

function PlanDays({
  planId,
  busy,
  onPick,
}: {
  planId: string;
  busy: boolean;
  onPick: (dayId: string) => void;
}) {
  const t = useTranslations("Calendar");
  const plan = usePlanDays(planId);
  if (!plan.data) return <LoadState answer={plan} error={t("planFailed")} />;
  return (
    <View className="gap-2 pl-4">
      {plan.data.days.map((day) => (
        <PickRow
          key={day.dayId}
          icon={Dumbbell}
          title={day.title}
          disabled={busy}
          onPress={() => onPick(day.dayId)}
        />
      ))}
    </View>
  );
}
