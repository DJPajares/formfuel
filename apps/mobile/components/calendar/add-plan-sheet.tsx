import {
  addDays,
  type IsoWeekday,
  monthOf,
  planFill,
  REPEAT_FILL_DEFAULT,
  repeatFillMax,
  SCHEDULE_WRITE_MAX,
  type ScheduledEntry,
  uuidv7,
} from "@formfuel/shared";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import Minus from "lucide-react-native/icons/minus";
import Plus from "lucide-react-native/icons/plus";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { loadAround, type NewEntry, type Outcome, usePlanDays, usePlans } from "../../lib/calendar";
import { calendarDate } from "../../lib/dates";
import { Button, IconButton } from "../button";
import { Choices } from "../choices";
import { FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";
import { LoadState } from "./load-state";
import { MonthGrid } from "./month-grid";
import { PickRow } from "./pick-row";
import { useShortDate } from "./words";

export type PlanSpread = {
  planId: string;
  entries: NewEntry[];
  replace?: { from: string; to: string };
};

/** A whole plan on the calendar: pick it, then when it starts, its training days and repeats. */
export function AddPlanSheet({
  clientId,
  start,
  today,
  onAdd,
  onRetry,
  onClose,
}: {
  clientId: string;
  /** The date to start on unless another is picked. */
  start: string;
  today: string;
  onAdd: (spread: PlanSpread) => Promise<Outcome>;
  /** Trying again after a failed load: the calendar itself may have changed. */
  onRetry: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("Calendar");
  const plans = usePlans();
  const [plan, setPlan] = useState<{ id: string; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title={plan?.title ?? t("addPlan")}
      description={t(plan ? "spreadBody" : "addPlanBody")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {plan ? (
        <Spread
          key={plan.id}
          clientId={clientId}
          planId={plan.id}
          initialStart={start}
          today={today}
          busy={busy}
          onRetry={onRetry}
          onBack={() => setPlan(null)}
          onAdd={async (spread) => {
            setBusy(true);
            const outcome = await onAdd(spread);
            setBusy(false);
            return outcome;
          }}
        />
      ) : (
        <SheetBody>
          {!plans.data ? (
            <LoadState answer={plans} error={t("plansFailed")} />
          ) : plans.data.length === 0 ? (
            <Text className="text-base text-muted-foreground">{t("noPlans")}</Text>
          ) : (
            plans.data.map((option) => (
              <PickRow
                key={option.id}
                title={option.title}
                detail={t("workoutCount", { count: option.dayCount })}
                onPress={() => setPlan(option)}
              />
            ))
          )}
        </SheetBody>
      )}
    </Sheet>
  );
}

function Spread({
  clientId,
  planId,
  initialStart,
  today,
  busy,
  onRetry,
  onBack,
  onAdd,
}: {
  clientId: string;
  planId: string;
  initialStart: string;
  today: string;
  busy: boolean;
  onRetry: () => void;
  onBack: () => void;
  onAdd: (spread: PlanSpread) => Promise<Outcome>;
}) {
  const t = useTranslations("Calendar");
  const shortDate = useShortDate();
  const plan = usePlanDays(planId);
  const [picked, setPicked] = useState(initialStart);
  // Left open past midnight, the date it had may be over.
  const start = picked < today ? today : picked;
  const [pickingFrom, setPickingFrom] = useState<string | null>(null);
  const [pickedDays, setPickedDays] = useState<IsoWeekday[] | null>(null);
  const [repeats, setRepeats] = useState(REPEAT_FILL_DEFAULT);
  const [replace, setReplace] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // One set of ids for the same dates, so a retry after a lost answer never adds them twice.
  const ids = useRef<{ key: string; ids: string[] }>({ key: "", ids: [] });

  const days = plan.data?.days ?? [];
  const weekdays = pickedDays ?? plan.data?.weekdays ?? [];
  const maxRepeats = repeatFillMax(days.length);
  const rounds = Math.min(repeats, maxRepeats);
  const around = useAround(clientId, { start, weekdays, repeats: rounds, days });
  const { fill, end, upcoming, locked } = planFill({
    start,
    weekdays,
    repeats: rounds,
    days,
    entries: around.entries ?? [],
  });
  const replacing = upcoming > 0 && replace;
  const tooMany = fill.length > SCHEDULE_WRITE_MAX;

  async function submit() {
    if (end === null) return;
    const key = JSON.stringify(fill);
    if (ids.current.key !== key) ids.current = { key, ids: fill.map(() => uuidv7()) };
    setError(null);
    const outcome = await onAdd({
      planId,
      entries: fill.map(({ localDate, day }, i) => ({
        id: ids.current.ids[i]!,
        localDate,
        dayId: day.dayId,
      })),
      ...(replacing && { replace: { from: start, to: end } }),
    });
    if (outcome !== "ok")
      setError(t(outcome === "full" || outcome === "refused" ? outcome : "fillFailed"));
  }

  if (!plan.data) {
    return (
      <>
        <LoadState answer={plan} error={t("planFailed")} />
        <View className="flex-row">
          <Button variant="outline" label={t("otherPlan")} onPress={onBack} />
        </View>
      </>
    );
  }
  return (
    <>
      <SheetBody>
        <Text className="text-sm text-foreground">
          {t("planWorkouts", { titles: days.map((day) => day.title).join(", ") })}
        </Text>
        <PickRow
          icon={CalendarDays}
          title={t("startsOn", { date: shortDate(start) })}
          expanded={pickingFrom !== null}
          onPress={() => setPickingFrom(pickingFrom === null ? monthOf(start).first : null)}
        />
        {pickingFrom !== null && (
          <MonthGrid
            month={pickingFrom}
            onMonth={setPickingFrom}
            selected={start}
            onSelect={(date) => {
              setPicked(date);
              setPickingFrom(null);
            }}
            today={today}
            min={today}
          />
        )}
        <WeekdayPicker value={weekdays} onChange={setPickedDays} />
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 text-sm font-medium text-foreground">{t("repeatsLabel")}</Text>
          <IconButton
            icon={Minus}
            variant="outline"
            label={t("fewerRepeats")}
            disabled={rounds <= 1}
            onPress={() => setRepeats(rounds - 1)}
          />
          <Text
            accessibilityLiveRegion="polite"
            className="min-w-20 text-center text-base font-semibold text-foreground"
          >
            {t("repeats", { count: rounds })}
          </Text>
          <IconButton
            icon={Plus}
            variant="outline"
            label={t("moreRepeats")}
            disabled={rounds >= maxRepeats}
            onPress={() => setRepeats(rounds + 1)}
          />
        </View>
        <Text accessibilityLiveRegion="polite" className="text-base text-foreground">
          {end === null
            ? t("fillNothing")
            : tooMany
              ? t("fillTooMany", { max: SCHEDULE_WRITE_MAX })
              : t("fillPreview", {
                  count: fill.length,
                  from: shortDate(fill[0]!.localDate),
                  to: shortDate(end),
                })}
        </Text>
        {end !== null && around.entries === null && !around.failed && (
          <Text accessibilityLiveRegion="polite" className="text-sm text-muted-foreground">
            {t("overlapChecking")}
          </Text>
        )}
        {around.failed && (
          <LoadState
            answer={{
              failed: true,
              refresh: () => {
                onRetry();
                return around.refresh();
              },
            }}
            error={t("overlapFailed")}
          />
        )}
        {upcoming > 0 && (
          <View className="gap-2">
            <Text className="text-sm font-medium text-foreground">
              {t("overlapUpcoming", { count: upcoming })}
            </Text>
            <Choices
              label={t("overlapLabel")}
              options={[
                { value: "replace", label: t("overlapReplace") },
                { value: "keep", label: t("overlapKeep") },
              ]}
              value={replace ? "replace" : "keep"}
              onChange={(value) => setReplace(value === "replace")}
            />
          </View>
        )}
        {locked > 0 && (
          <Text className="text-sm text-muted-foreground">
            {t("overlapLocked", { count: locked })}
          </Text>
        )}
        {error && <FieldError>{error}</FieldError>}
      </SheetBody>
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("otherPlan")} disabled={busy} onPress={onBack} />
        <Button
          label={
            busy
              ? t("filling")
              : replacing
                ? t("fillReplace", { old: upcoming, count: fill.length })
                : t("fill", { count: fill.length })
          }
          disabled={busy || end === null || tooMany || around.entries === null}
          onPress={() => void submit()}
        />
      </View>
    </>
  );
}

/** What the calendar already holds where the plan would go: null until that is known. */
function useAround(clientId: string, spread: Parameters<typeof loadAround>[1]) {
  const [tries, setTries] = useState(0);
  const key = JSON.stringify([clientId, spread, tries]);
  const [answer, setAnswer] = useState<{ key: string; entries: ScheduledEntry[] | null }>();
  useEffect(() => {
    let current = true;
    // A short wait, so stepping through repeats asks once.
    const timer = setTimeout(() => {
      const [id, asked] = JSON.parse(key) as [string, typeof spread, number];
      loadAround(id, asked).then(
        (entries) => current && setAnswer({ key, entries }),
        () => current && setAnswer({ key, entries: null }),
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [key]);
  const known = answer?.key === key ? answer : null;
  return {
    entries: known?.entries ?? null,
    failed: known?.entries === null,
    refresh: async () => setTries(tries + 1),
  };
}

/** A Monday, to name the weekdays in the phone's language. */
const A_MONDAY = "2024-01-01";
const WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

function WeekdayPicker({
  value,
  onChange,
}: {
  value: readonly IsoWeekday[];
  onChange: (weekdays: IsoWeekday[]) => void;
}) {
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const name = (weekday: IsoWeekday, style: "long" | "narrow") =>
    format.dateTime(calendarDate(addDays(A_MONDAY, weekday - 1)), {
      weekday: style,
      timeZone: "UTC",
    });
  return (
    <View className="gap-2">
      <Text className="text-sm font-medium text-foreground">{t("weekdays")}</Text>
      <View className="flex-row gap-1">
        {WEEKDAYS.map((weekday) => {
          const on = value.includes(weekday);
          return (
            <Pressable
              key={weekday}
              accessibilityRole="checkbox"
              accessibilityLabel={name(weekday, "long")}
              accessibilityState={{ checked: on }}
              onPress={() =>
                onChange(WEEKDAYS.filter((day) => (day === weekday ? !on : value.includes(day))))
              }
              className={`h-12 flex-1 items-center justify-center rounded-xl border active:opacity-80 ${
                on ? "border-primary bg-primary" : "border-border"
              }`}
            >
              <Text
                className={`text-base font-semibold ${
                  on ? "text-primary-foreground" : "text-foreground"
                }`}
              >
                {name(weekday, "narrow")}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
