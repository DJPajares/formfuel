import { type DayMark, weekMarks } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import { View } from "react-native";
import { Text } from "../text";
import { useFormatter, useTranslations } from "use-intl";
import type { ClientPage } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useBeside } from "../breakpoints";
import { useColors } from "../colors";
import { HubCard } from "./hub-card";
import { Ring } from "../summary";

const MARK: Record<DayMark, string> = {
  done: "bg-primary",
  missed: "border-2 border-warning",
  today: "border-2 border-primary",
  planned: "border-2 border-dashed border-muted-foreground",
  none: "bg-surface-raised",
};

/** Each day of a week with its mark. */
export function WeekStrip({ marks }: { marks: readonly { date: string; mark: DayMark }[] }) {
  const t = useTranslations("ClientHub");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const colors = useColors();
  const day = (localDate: string, weekday: "narrow" | "long") =>
    format.dateTime(calendarDate(localDate), { weekday, timeZone: "UTC" });
  return (
    <View className="max-w-md flex-row justify-between">
      {marks.map(({ date, mark }) => (
        <View
          key={date}
          accessible
          accessibilityLabel={
            mark === "none"
              ? t("dayNone", { day: day(date, "long") })
              : t("dayMark", {
                  day: day(date, "long"),
                  status: tSchedule(mark === "planned" ? "status_upcoming" : `status_${mark}`),
                })
          }
          className="items-center gap-1"
        >
          <Text className="text-sm font-semibold text-muted-foreground">{day(date, "narrow")}</Text>
          <View className={`size-8 items-center justify-center rounded-full ${MARK[mark]}`}>
            {mark === "done" && (
              <Check size={16} strokeWidth={3} color={colors["primary-foreground"]} />
            )}
            {mark === "missed" && <X size={18} strokeWidth={3} color={colors.warning} />}
          </View>
        </View>
      ))}
    </View>
  );
}

/** This week at a glance: done against the target or schedule, each day, and how they feel. */
export function ClientWeek({
  client,
  today,
  onOpen,
}: {
  client: ClientPage;
  today: string;
  /** Opens the whole week. */
  onOpen: () => void;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const beside = useBeside();
  const { week, plan } = client;
  const { completed, target, missed } = week;
  const day = (localDate: string) =>
    format.dateTime(calendarDate(localDate), { weekday: "short", timeZone: "UTC" });
  const marks = weekMarks({
    weekStart: week.weekStart,
    today,
    workouts: week.workouts,
    missed,
    entries: plan?.calendar?.entries ?? [],
  });
  return (
    <HubCard title={t("weekHeading")} onPress={onOpen}>
      <View className="gap-4 md:flex-row md:items-center md:gap-7">
        <View className="flex-row items-center gap-5">
          <View accessible={false} aria-hidden>
            <Ring
              size={64}
              tone={target !== null && completed >= target ? "success" : "primary"}
              value={target ? completed / target : completed > 0 ? 1 : 0}
              label={
                target === null ? format.number(completed) : t("ring", { done: completed, target })
              }
            />
          </View>
          {!beside && <Done week={week} />}
        </View>
        <View className="gap-3 md:flex-share">
          {beside && <Done week={week} />}
          <WeekStrip marks={marks} />
          {missed.length > 0 && (
            <Text className="text-sm font-medium text-warning">
              {t("missedLine", {
                // Hermes has no Intl.ListFormat.
                workouts: missed
                  .map(({ title, localDate }) => t("missedWorkout", { title, day: day(localDate) }))
                  .join(", "),
              })}
            </Text>
          )}
        </View>
        <Readiness week={week} />
      </View>
    </HubCard>
  );
}

function Done({ week: { completed, target } }: { week: ClientPage["week"] }) {
  const t = useTranslations("ClientHub");
  return (
    <Text className="shrink text-lg font-bold text-card-foreground">
      {target === null
        ? t("weekDoneNoTarget", { count: completed })
        : t("weekDone", { completed, target })}
    </Text>
  );
}

/** How they felt before this week's workouts, on average. */
function Readiness({ week: { readiness } }: { week: ClientPage["week"] }) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const said = (["energy", "soreness"] as const).filter((key) => readiness[key] !== null);
  if (said.length === 0) return null;
  return (
    <View className="flex-row gap-2.5 md:flex-col">
      {said.map((key) => (
        <View
          key={key}
          accessible
          accessibilityLabel={`${t(key)}, ${t("outOfFive", {
            value: format.number(readiness[key] ?? 0, { maximumFractionDigits: 1 }),
          })}`}
          className="rounded-xl bg-surface-raised px-3.5 py-2"
        >
          <Text className="text-xs text-muted-foreground">{t(key)}</Text>
          <Text className="text-base font-bold text-foreground">
            {format.number(readiness[key] ?? 0, { maximumFractionDigits: 1 })}
          </Text>
        </View>
      ))}
    </View>
  );
}
