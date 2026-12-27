import {
  canClientMove,
  type DeviceOverview,
  entryStatus,
  isMuscle,
  nextScheduledAfter,
  type PlanOverview,
  type ScheduledEntry,
} from "@formfuel/shared";
import { useRouter } from "expo-router";
import type { LucideIcon } from "lucide-react-native";
import Check from "lucide-react-native/icons/check";
import Moon from "lucide-react-native/icons/moon";
import Play from "lucide-react-native/icons/play";
import Sparkles from "lucide-react-native/icons/sparkles";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { calendarDate, workoutPath } from "../lib/dates";
import { Button } from "./button";
import { type Color, useColors } from "./colors";
import { type Move, MoveSheet } from "./calendar/move-days";
import { MainAction } from "./main-action";
import { MuscleZoom } from "./muscle-zoom";
import { Press } from "./press";
import { StatusLabel } from "./schedule-status";
import { Text } from "./text";

/** The card Today leads with. Beside the summary cards on a wide screen it is as high as they are. */
export const HERO_CARD = "grow gap-3 rounded-4xl bg-card p-4 md:p-6 lg:p-8";
export const HERO_TITLE =
  "text-[44px] leading-[46px] font-bold tracking-tighter text-card-foreground lg:text-6xl lg:leading-[62px]";

/** One action as wide as a phone, and no wider than a hand's reach on a tablet. */
export function HeroAction({ children }: { children: ReactNode }) {
  return (
    <View className="w-full flex-row md:max-w-80 md:self-center lg:max-w-full">{children}</View>
  );
}

/** The one filled action of the day, which floats over the page while it is out of view. */
export function StartAction(action: { label: string; onPress: () => void }) {
  return (
    <MainAction solid icon={Play} {...action}>
      <HeroAction>
        <Button hero solid icon={Play} {...action} />
      </HeroAction>
    </MainAction>
  );
}

/**
 * The picked day, big: its workout with the muscles it works and one action, or a rest day. Other
 * workouts of that day are listed under it.
 */
export function TodayHero({
  overview,
  today,
  picked,
  move,
}: {
  overview: DeviceOverview;
  today: string;
  /** Today, or another day of this week of the calendar. */
  picked: string;
  move: Move;
}) {
  const t = useTranslations("Today");
  const tDay = useTranslations("PlanDay");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const router = useRouter();
  const [moving, setMoving] = useState<ScheduledEntry | null>(null);
  const { calendar, nextUp, nextUpScheduledId, week } = overview;
  const entries = (calendar?.entries ?? []).filter((entry) => entry.localDate === picked);
  const shown =
    (picked === today
      ? entries.find((entry) =>
          // No Next up while the first one left was deleted from the plan: the next startable one is.
          nextUp ? entry.id === nextUpScheduledId : entry.doneDate === null && entry.dayId !== null,
        )
      : (entries.find((entry) => entry.doneDate === null) ?? entries[0])) ?? null;

  let hero: ReactNode;
  if (shown) {
    const status = entryStatus(shown, today);
    const day = overview.days.find(({ dayId }) => dayId === shown.dayId);
    const { dayId } = shown;
    hero = (
      <Workout
        title={shown.title}
        day={day}
        note={
          <>
            {(status !== "today" || shown.movedFrom) && (
              <StatusLabel large status={status} movedFrom={shown.movedFrom} />
            )}
            {day && status !== "done" && (
              <Note>{tDay("minutes", { minutes: day.estimatedMinutes })}</Note>
            )}
          </>
        }
      >
        {status === "done" ? (
          <HeroAction>
            <Button
              hero
              variant="secondary"
              label={t("seeResults")}
              onPress={() => router.navigate("/progress")}
            />
          </HeroAction>
        ) : (
          dayId && (
            <StartAction
              label={
                status === "missed"
                  ? tSchedule("doLate")
                  : status === "inProgress"
                    ? tSchedule("resume")
                    : t("start")
              }
              onPress={() => router.navigate(workoutPath(dayId, shown.id))}
            />
          )
        )}
        {canClientMove(shown, today) && (
          <Quiet label={tSchedule("moveOther")} onPress={() => setMoving(shown)} />
        )}
      </Workout>
    );
  } else if (picked !== today) {
    hero = (
      <Rest
        icon={Moon}
        title={tSchedule("restBadge")}
        body={tSchedule(picked < today ? "dayNothingPast" : "dayRest")}
      />
    );
  } else if (nextUp && week.target !== null && week.completed >= week.target) {
    hero = (
      <Message
        icon={Sparkles}
        color="success"
        title={t("targetHitHeadline")}
        body={t("targetHitBody", { target: week.target })}
      >
        <Button
          hero
          variant="secondary"
          icon={Play}
          label={t("startNextRotation", { title: nextUp.title })}
          onPress={() => router.navigate(workoutPath(nextUp.dayId))}
        />
      </Message>
    );
  } else if (nextUp) {
    hero = (
      <Workout
        title={nextUp.title}
        day={nextUp}
        note={
          <Note>
            {t("rotationNote", {
              minutes: nextUp.estimatedMinutes,
              position: nextUp.position + 1,
              count: overview.dayCount,
            })}
          </Note>
        }
      >
        <StartAction
          label={t("start")}
          onPress={() => router.navigate(workoutPath(nextUp.dayId))}
        />
        <Quiet link label={t("pickAnother")} onPress={() => router.navigate("/plan")} />
      </Workout>
    );
  } else {
    const next = nextScheduledAfter(overview, today);
    const done = entries.some((entry) => entry.doneDate !== null);
    hero = (
      <Rest
        icon={done ? Check : Moon}
        color={done ? "success" : undefined}
        title={tSchedule(done ? "doneToday" : "restBadge")}
        body={
          next
            ? tSchedule("restNext", {
                title: next.title,
                date: format.dateTime(calendarDate(next.localDate), {
                  weekday: "long",
                  month: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }),
              })
            : tSchedule("restNothingNext")
        }
      />
    );
  }

  // On today a rest day's card already speaks for what was done.
  const others = entries.filter(
    (entry) => entry.id !== shown?.id && (picked !== today || shown !== null),
  );
  return (
    <View className={HERO_CARD}>
      {hero}
      {moving && (
        <MoveSheet
          entry={moving}
          today={today}
          entries={calendar?.entries ?? []}
          move={move}
          onClose={() => setMoving(null)}
        />
      )}
      {others.length > 0 && (
        <View className="gap-2">
          {others.map((entry) => (
            <Other key={entry.id} entry={entry} today={today} />
          ))}
        </View>
      )}
    </View>
  );
}

const Note = ({ children }: { children: string }) => (
  <Text style={{ fontVariant: ["tabular-nums"] }} className="text-base text-muted-foreground">
    {children}
  </Text>
);

function Workout({
  title,
  note,
  day,
  children,
}: {
  title: string;
  note: ReactNode;
  day: PlanOverview["days"][number] | undefined;
  children: ReactNode;
}) {
  const tMuscles = useTranslations("Muscles");
  const tags = day?.muscleTags ?? [];
  return (
    <View className="grow gap-3">
      <View className="gap-2 px-1">
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} className={HERO_TITLE}>
          {title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-3">{note}</View>
      </View>
      <View className="grow justify-center">
        {/* The width is on a box of its own: React Native works out the height for the width
            before its maximum. */}
        <View className="w-[72%] max-w-[260px] self-center md:w-72 md:max-w-72 lg:w-full lg:max-w-[420px]">
          <MuscleZoom large name={title} primary={tags} className="aspect-[290/268] w-full" />
        </View>
      </View>
      {(tags.length > 0 || day?.description) && (
        <View className="gap-1 px-1">
          {tags.length > 0 && (
            <Text className="text-base font-medium text-card-foreground">
              {tags.map((tag) => (isMuscle(tag) ? tMuscles(tag) : tag)).join(", ")}
            </Text>
          )}
          {day?.description && (
            <Text numberOfLines={2} className="text-sm text-muted-foreground">
              {day.description}
            </Text>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

function Message({
  icon: Icon,
  color = "muted-foreground",
  title,
  body,
  children,
}: {
  icon: LucideIcon;
  color?: Color;
  title: string;
  body: string;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <View className="grow justify-between gap-8">
      <View className="gap-3 px-1">
        <Icon size={36} color={colors[color]} />
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} className={HERO_TITLE}>
          {title}
        </Text>
        <Text className="text-base text-muted-foreground">{body}</Text>
      </View>
      <HeroAction>{children}</HeroAction>
    </View>
  );
}

function Rest(message: { icon: LucideIcon; color?: Color; title: string; body: string }) {
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  return (
    <Message {...message}>
      <Button
        hero
        variant="secondary"
        label={tSchedule("trainAnyway")}
        onPress={() => router.navigate("/plan")}
      />
    </Message>
  );
}

/** What else can be done with the workout, under its button. */
function Quiet({
  label,
  link = false,
  onPress,
}: {
  label: string;
  /** It opens a page and does nothing else. */
  link?: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole={link ? "link" : "button"}
      onPress={onPress}
      className="-mb-1 min-h-12 items-center justify-center self-center px-3 active:opacity-80"
    >
      <Text className="text-sm font-medium text-muted-foreground">{label}</Text>
    </Press>
  );
}

/** One more workout of the day. */
function Other({ entry, today }: { entry: ScheduledEntry; today: string }) {
  const t = useTranslations("Schedule");
  const router = useRouter();
  const status = entryStatus(entry, today);
  const { title, dayId } = entry;
  const [label, spoken] =
    status === "missed"
      ? (["doLate", "doLateLabel"] as const)
      : status === "inProgress"
        ? (["resume", "resumeLabelFor"] as const)
        : (["start", "startLabelFor"] as const);
  return (
    <View className="min-h-14 flex-row items-center gap-3 rounded-2xl bg-surface-raised py-2 pr-2 pl-4">
      <View className="flex-1">
        <Text numberOfLines={2} className="text-base font-semibold text-foreground">
          {title}
        </Text>
        <StatusLabel status={status} />
      </View>
      {status !== "done" && dayId && (
        <Button
          small
          fit
          label={t(label)}
          accessibilityLabel={t(spoken, { title })}
          onPress={() => router.navigate(workoutPath(dayId, entry.id))}
        />
      )}
    </View>
  );
}
