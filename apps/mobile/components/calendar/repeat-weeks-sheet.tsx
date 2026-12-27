import {
  groupByWeek,
  repeatChoices,
  repeatLastWeeks,
  type RepeatWeeks,
  uuidv7,
} from "@formfuel/shared";
import { useRef, useState } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { type NewEntry, type Outcome, useCalendarWorkouts } from "../../lib/calendar";
import { calendarDate } from "../../lib/dates";
import { Button } from "../button";
import { Choices } from "../choices";
import { FieldError } from "../field";
import { Sheet, SheetBody } from "../sheet";
import { Text } from "../text";
import { LoadState } from "./load-state";

/** Repeats a calendar's last weeks after its last workout (PRD §8.3), shown before it is added. */
export function RepeatWeeksSheet({
  clientId,
  today,
  onAdd,
  onClose,
}: {
  clientId: string;
  today: string;
  onAdd: (entries: NewEntry[]) => Promise<Outcome>;
  onClose: () => void;
}) {
  const t = useTranslations("Calendar");
  const format = useFormatter();
  const answer = useCalendarWorkouts(clientId);
  // The first answer stays: one asked for again after a lost save would already hold the new weeks,
  // and a retry would add more after them.
  const [held, setHeld] = useState(answer.data);
  if (!held && answer.data) setHeld(answer.data);
  const [picked, setPicked] = useState<RepeatWeeks | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One set of ids for the same workouts, so a retry after a lost answer never adds them twice.
  const ids = useRef<{ key: string; ids: string[] }>({ key: "", ids: [] });

  const { lastDate = null, lastWeeks = [], workouts = [] } = held ?? {};
  const choices = repeatChoices(lastWeeks);
  const weeks = picked ?? (choices.includes(2) ? 2 : choices[0]);
  const { fill, missing } =
    lastDate !== null && weeks !== undefined
      ? repeatLastWeeks({ lastDate, today, weeks, lastWeeks, workouts })
      : { fill: [], missing: [] };

  async function submit() {
    const key = JSON.stringify(fill);
    if (ids.current.key !== key) ids.current = { key, ids: fill.map(() => uuidv7()) };
    setError(null);
    setBusy(true);
    const outcome = await onAdd(
      fill.map(({ localDate, dayId }, i) => ({ id: ids.current.ids[i]!, localDate, dayId })),
    );
    setBusy(false);
    if (outcome !== "ok")
      setError(t(outcome === "full" || outcome === "refused" ? outcome : "repeatFailed"));
  }

  return (
    <Sheet
      title={t("repeatWeeks")}
      description={t("repeatWeeksBody")}
      closeLabel={t("close")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetBody>
        {!held ? (
          <LoadState answer={answer} error={t("loadFailed")} />
        ) : choices.length === 0 || weeks === undefined ? (
          <Text className="text-base text-muted-foreground">{t("repeatNothing")}</Text>
        ) : (
          <>
            {choices.length > 1 && (
              <View className="gap-2">
                <Text className="text-base font-medium text-foreground">
                  {t("repeatWeeksLabel")}
                </Text>
                <Choices
                  strong
                  raised
                  label={t("repeatWeeksLabel")}
                  options={choices.map((value) => ({
                    value,
                    label: t("weekCount", { count: value }),
                  }))}
                  value={weeks}
                  onChange={setPicked}
                />
              </View>
            )}
            {groupByWeek(fill).map(({ start, days }) => (
              <View key={start} className="gap-1.5">
                <Text accessibilityRole="header" className="text-base text-muted-foreground">
                  {t("weekOf", {
                    date: format.dateTime(calendarDate(start), {
                      day: "numeric",
                      month: "short",
                      timeZone: "UTC",
                    }),
                  })}
                </Text>
                <View className="gap-2 rounded-2xl bg-card px-4 py-3">
                  {days.map(({ localDate, title }, i) => (
                    <View key={i} accessible className="flex-row gap-3">
                      <Text className="min-w-10 text-base text-muted-foreground">
                        {format.dateTime(calendarDate(localDate), {
                          weekday: "short",
                          timeZone: "UTC",
                        })}
                      </Text>
                      <Text className="flex-1 text-base font-semibold text-foreground">
                        {title}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
            {missing.length > 0 && (
              <Text className="text-base text-muted-foreground">
                {t("repeatMissing", { count: missing.length, titles: missing.join(", ") })}
              </Text>
            )}
          </>
        )}
      </SheetBody>
      {error && <FieldError>{error}</FieldError>}
      {weeks !== undefined && (
        <View className="flex-row">
          <Button
            label={busy ? t("filling") : t("fill", { count: fill.length })}
            disabled={busy || fill.length === 0}
            onPress={() => void submit()}
          />
        </View>
      )}
    </Sheet>
  );
}
