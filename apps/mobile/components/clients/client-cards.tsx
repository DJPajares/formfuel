import { planStatus, weekMarks } from "@formfuel/shared";
import { router } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import type { ReactNode } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import type { ClientPage } from "../../lib/clients";
import { calendarDate } from "../../lib/dates";
import { useDayWord } from "../../lib/day-word";
import type { ClientProgress, useHistory } from "../../lib/progress";
import { useColors } from "../colors";
import { MuscleFigure } from "../muscle-figure";
import { useFoodWords } from "../nutrition/words";
import { Press } from "../press";
import { CardHeading, MeterBar, Ring, SUMMARY_CARD, WeekColumns } from "../summary";
import { Text } from "../text";
import { type StripDay, WeekStrip } from "../week-strip";

// The cards of a client's page, as on the web: each one opens its area.

const LINK = `active:opacity-80 ${SUMMARY_CARD}`;
const WEEKS = 8;

const Lead = ({ pr = false, children }: { pr?: boolean; children: string }) => (
  <Text
    style={{ fontVariant: ["tabular-nums"] }}
    className={`text-lg leading-6 font-semibold ${pr ? "text-pr" : "text-card-foreground"}`}
  >
    {children}
  </Text>
);
const Small = ({ children }: { children: string }) => (
  <Text style={{ fontVariant: ["tabular-nums"] }} className="text-sm text-muted-foreground">
    {children}
  </Text>
);

/** This week: done of target, how they feel, and each day's mark. Opens the weekly summary. */
export function WeekCard({
  client: { week, plan },
  clientId,
  today,
}: {
  client: ClientPage;
  clientId: string;
  today: string;
}) {
  const t = useTranslations("ClientHub");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const { completed, target, readiness } = week;
  const days: StripDay[] = weekMarks({
    weekStart: week.weekStart,
    today,
    workouts: week.workouts,
    missed: week.missed,
    entries: plan?.calendar?.entries ?? [],
  }).map(({ date, mark }) => {
    const day = format.dateTime(calendarDate(date), { weekday: "long", timeZone: "UTC" });
    const status = mark === "none" ? null : mark === "planned" ? "upcoming" : mark;
    return {
      date,
      status,
      label: status
        ? t("dayMark", { day, status: tSchedule(`status_${status}`) })
        : t("dayNone", { day }),
    };
  });
  const feelings = (
    [
      ["energy", readiness.energy, "primary"],
      ["soreness", readiness.soreness, "warning"],
    ] as const
  ).flatMap(([key, score, tone]) => (score === null ? [] : [{ key, score, tone }]));
  const outOfFive = (score: number) =>
    t("ofFive", { value: format.number(score, { maximumFractionDigits: 1 }) });
  return (
    <Press
      accessibilityRole="link"
      // In full: iOS reads only the strip's own label when it puts one together itself.
      accessibilityLabel={[
        t("weekHeading"),
        `${format.number(completed)} ${target === null ? t("doneLabel") : t("ofTarget", { target })}`,
        ...feelings.map(({ key, score }) => `${t(key)}, ${outOfFive(score)}`),
        ...days.map(({ label }) => label),
      ].join(", ")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/week", params: { clientId } })
      }
      className={`gap-4 ${LINK}`}
    >
      <CardHeading title={t("weekHeading")} note={t("summary")} opens />
      <View className="flex-row items-center gap-5">
        <Ring
          value={target ? completed / target : completed > 0 ? 1 : 0}
          tone={target !== null && completed >= target ? "success" : "primary"}
          label={format.number(completed)}
          under={target === null ? t("doneLabel") : t("ofTarget", { target })}
        />
        <View className="flex-1 gap-3.5">
          {feelings.map(({ key, score, tone }) => (
            <MeterBar
              key={key}
              label={t(key)}
              note={outOfFive(score)}
              value={score / 5}
              tone={tone}
            />
          ))}
          {feelings.length === 0 && (
            <Text className="text-base text-muted-foreground">{t("noCheckIns")}</Text>
          )}
        </View>
      </View>
      <WeekStrip days={days} selected={today} today={today} label={t("weekHeading")} />
    </Press>
  );
}

/** Where they are in the plan: today's or the next workout, or a day off. Opens the schedule. */
export function PlanCard({
  client: { plan },
  clientId,
  self,
  today,
  fresh,
}: {
  client: ClientPage;
  clientId: string;
  self: boolean;
  today: string;
  /** False for an answer from before midnight, which can't speak for today. */
  fresh: boolean;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const colors = useColors();
  const status = plan && planStatus({ ...plan, dayCount: plan.days.length }, today);
  const name = plan?.planTitle ?? "";
  let caption: string | null = null;
  let title = name;
  let note: string | null = null;
  let tags: readonly string[] = [];
  if (!status) {
    title = t("noPlan");
    note = t(self ? "noPlanBodySelf" : "noPlanBody");
  } else if (fresh) {
    caption = name;
    if (status.kind === "noDays") {
      title = t("noDays");
    } else if (status.kind === "workout") {
      caption = t(status.scheduledToday ? "planToday" : "planNext", { plan: name });
      title = status.title;
      note = t("minutes", { minutes: status.minutes });
      tags = plan.nextUp?.muscleTags ?? [];
    } else {
      title = t(status.doneToday ? "doneToday" : "restToday");
      // With the date: the next workout can be weeks away.
      note = status.next
        ? t("thenNext", {
            title: status.next.title,
            day: format.dateTime(calendarDate(status.next.localDate), {
              weekday: "short",
              day: "numeric",
              month: "short",
              timeZone: "UTC",
            }),
          })
        : t("nothingNext");
    }
  }
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={[t("pagePlan"), caption, title, note].filter(Boolean).join(", ")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/calendar", params: { clientId } })
      }
      className={`min-h-26 flex-row items-center gap-3.5 ${LINK}`}
    >
      <View className="flex-1 gap-0.5">
        {caption && <Text className="text-base text-muted-foreground">{caption}</Text>}
        <Text className="text-2xl leading-8 font-bold tracking-tight text-card-foreground">
          {title}
        </Text>
        {note && <Text className="text-base text-muted-foreground">{note}</Text>}
      </View>
      {tags.length > 0 && (
        <View className="h-21 w-28 md:h-27 md:w-36">
          <MuscleFigure primary={tags} />
        </View>
      )}
      <ChevronRight size={18} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
    </Press>
  );
}

/** Half a row, as high as the card beside it: a title, a picture, and what it comes to. */
function HalfCard({
  title,
  label,
  picture,
  onPress,
  children,
}: {
  title: string;
  /** Where it leads, for screen readers. */
  label: string;
  picture: ReactNode;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Press
      accessibilityRole="link"
      accessibilityHint={label}
      onPress={onPress}
      className={`flex-1 gap-3 ${LINK}`}
    >
      <CardHeading title={title} opens />
      <View className="grow justify-between gap-3.5">
        {picture}
        <View className="gap-0.5">{children}</View>
      </View>
    </Press>
  );
}

/** Food days this week and today's target. Opens the nutrition targets. */
export function FoodCard({
  client: { targets, week },
  clientId,
  self,
  fresh,
  thisWeek,
}: {
  client: ClientPage;
  clientId: string;
  self: boolean;
  fresh: boolean;
  /** False once the week they were asked for is over. */
  thisWeek: boolean;
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const { kcal } = useFoodWords("full");
  const { dayType, training, rest } = targets;
  const active = dayType === "training" ? training : rest;
  const some = training !== null || rest !== null;
  return (
    <HalfCard
      title={t("foodHeading")}
      label={t("pageNutrition")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/nutrition", params: { clientId } })
      }
      picture={
        thisWeek && (
          <Ring
            size={92}
            tone="success"
            value={week.foodLogDays / 7}
            label={format.number(week.foodLogDays)}
            under={t("ofTarget", { target: 7 })}
          />
        )
      }
    >
      {!some && <Lead>{t(self ? "noTargetsSelf" : "noTargets")}</Lead>}
      {some && fresh && (
        <>
          <Lead>{active ? kcal(active.kcal) : t("noTargetToday")}</Lead>
          <Small>{t(dayType === "training" ? "trainingDay" : "restDay")}</Small>
          {active && (
            <Small>
              {t("macros", { protein: active.proteinG, carbs: active.carbsG, fat: active.fatG })}
            </Small>
          )}
        </>
      )}
    </HalfCard>
  );
}

/** Workouts over the last weeks and the latest one. Opens the history. */
export function WorkoutsCard({
  clientId,
  today,
  history: { workouts, failed },
  weeks: all,
}: {
  clientId: string;
  today: string;
  history: Pick<ReturnType<typeof useHistory>, "workouts" | "failed">;
  weeks: ClientProgress["weeks"];
}) {
  const t = useTranslations("ClientHub");
  const format = useFormatter();
  const dayWord = useDayWord();
  const weeks = all.slice(-WEEKS);
  const last = workouts?.[0];
  const line =
    last &&
    t("lastWorkout", {
      title: last.title ?? t("untitled"),
      day: dayWord(last.localDate, today),
    });
  return (
    <HalfCard
      title={t("workoutsHeading")}
      label={t("pageHistory")}
      onPress={() =>
        router.navigate({ pathname: "/clients/[clientId]/progress", params: { clientId } })
      }
      picture={
        weeks.length > 0 && (
          <View
            accessibilityLabel={t("weeksChartLabel", {
              // Hermes has no Intl.ListFormat.
              counts: weeks.map(({ completed }) => format.number(completed)).join(", "),
            })}
          >
            <WeekColumns tight weeks={weeks} />
          </View>
        )
      }
    >
      {line && last.prs.length > 0 ? (
        <>
          <Lead pr>{t("newBests", { count: last.prs.length })}</Lead>
          <Small>{line}</Small>
        </>
      ) : line ? (
        <Lead>{line}</Lead>
      ) : (
        (workouts || failed) && <Lead>{t(workouts ? "noWorkouts" : "cardFailed")}</Lead>
      )}
    </HalfCard>
  );
}
