import {
  type DaySummary,
  type DeviceOverview,
  entryStatus,
  isMuscle,
  overviewOnDevice,
  type PlanOverview,
  type ScheduledEntry,
} from "@formfuel/shared";
import { router } from "expo-router";
import CalendarDays from "lucide-react-native/icons/calendar-days";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Play from "lucide-react-native/icons/play";
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { useBeside, useDesktop } from "../../components/breakpoints";
import { Button, IconButton } from "../../components/button";
import { EntryPreview } from "../../components/calendar/entry-preview";
import { type Move, useClientMove } from "../../components/calendar/move-days";
import { CoachSwitch } from "../../components/coach-switch";
import { useColors } from "../../components/colors";
import { Grid } from "../../components/grid";
import { MainAction } from "../../components/main-action";
import { MuscleFigure } from "../../components/muscle-figure";
import { GroupLabel, PageTitle } from "../../components/page-title";
import { PlanGate } from "../../components/plan-gate";
import { Press } from "../../components/press";
import { ResumeRow } from "../../components/resume-card";
import { type Notice, NoticeBar } from "../../components/notice-bar";
import { StatusLabel, useStatusText } from "../../components/schedule-status";
import { Screen } from "../../components/screen";
import { Ring, SUMMARY_CARD } from "../../components/summary";
import { Text } from "../../components/text";
import { WorkoutPreview } from "../../components/workout-preview";
import { useAccount } from "../../lib/account";
import { calendarDate, workoutPath } from "../../lib/dates";
import { useFinishedHere, useOpenWorkout } from "../../lib/live";
import { useToday } from "../../lib/use-today";

/** Everything on this page is in the overview. */
const nothingElse = async () => undefined;
const tabular = { fontVariant: ["tabular-nums" as const] };

/** The client's plan with this week's progress, then its workouts (PRD §8). */
export default function PlanScreen() {
  const t = useTranslations("PlanPage");
  const tSchedule = useTranslations("Schedule");
  const { overview, inbox } = useAccount();
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const move = useClientMove(setNotice, nothingElse);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([overview.refresh(), inbox.refresh()]);
    setRefreshing(false);
  }

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      footer={notice && <NoticeBar notice={notice} onDismiss={() => setNotice(null)} />}
    >
      <PageTitle main title={t("title")}>
        {overview.data?.calendar && (
          <Button
            small
            fit
            link
            variant="secondary"
            icon={CalendarDays}
            label={tSchedule("openCalendar")}
            accessibilityLabel={tSchedule("openCalendarLabel")}
            onPress={() => router.navigate("/calendar")}
          />
        )}
      </PageTitle>
      <CoachSwitch />
      <PlanGate retry={() => void refresh()} retrying={refreshing}>
        {(plan) => <Plan plan={plan} move={move} />}
      </PlanGate>
    </Screen>
  );
}

function Plan({ plan, move }: { plan: PlanOverview; move: Move }) {
  const { account } = useAccount();
  const today = useToday();
  const open = useOpenWorkout(account.id);
  const finished = useFinishedHere(account.id);
  const overview = overviewOnDevice(plan, finished, today);
  // The open workout is then what to go on with, not the one that is up.
  const resuming = Boolean(open?.session.planDayId);
  return (
    <View className="gap-4 md:gap-6">
      {open && <ResumeRow workout={open} />}
      <PlanCard overview={overview} />
      {overview.calendar ? (
        <Weeks
          overview={overview}
          entries={overview.calendar.entries}
          today={today}
          resuming={resuming}
          move={move}
        />
      ) : (
        <Rotation overview={overview} resuming={resuming} />
      )}
    </View>
  );
}

/** The plan with this week's progress as a ring. */
function PlanCard({ overview }: { overview: DeviceOverview }) {
  const t = useTranslations("PlanPage");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const { calendar, planTitle } = overview;
  const { completed, target, weekEnd } = overview.week;
  const met = target !== null && completed >= target;
  const next = calendar?.next;
  // Its own row says when it is, unless it is after next week.
  const listed = calendar?.entries.some((entry) => entry.localDate > weekEnd);
  const line =
    target !== null
      ? met
        ? t("targetHit")
        : t("leftThisWeek", { count: target - completed })
      : !calendar
        ? t("doneThisWeek", { count: completed })
        : next && !listed
          ? tSchedule("restNext", {
              title: next.title,
              date: format.dateTime(calendarDate(next.localDate), {
                weekday: "long",
                month: "short",
                day: "numeric",
                timeZone: "UTC",
              }),
            })
          : tSchedule("clientEmpty");
  const under = target !== null ? t("ofTarget", { target }) : t("doneLabel");
  return (
    <View className={`flex-row items-center gap-4.5 md:p-6 ${SUMMARY_CARD}`}>
      <View accessible accessibilityLabel={`${format.number(completed)} ${under}`}>
        <Ring
          size={96}
          tone={met ? "success" : "primary"}
          value={target ? completed / target : completed > 0 ? 1 : 0}
          label={format.number(completed)}
          under={under}
        />
      </View>
      <View className="flex-1 gap-1">
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          className="text-xl leading-6 font-semibold tracking-tight text-card-foreground md:text-2xl md:leading-8"
        >
          {planTitle || t("title")}
        </Text>
        <Text className="text-base text-muted-foreground">{line}</Text>
      </View>
    </View>
  );
}

/** On a calendar, the workouts of this week and next week, each on its date (PRD §8.3). */
function Weeks({
  overview: { days, week },
  entries,
  today,
  resuming,
  move,
}: {
  overview: DeviceOverview;
  entries: readonly ScheduledEntry[];
  today: string;
  resuming: boolean;
  move: Move;
}) {
  const t = useTranslations("PlanPage");
  const tSchedule = useTranslations("Schedule");
  const format = useFormatter();
  const statusText = useStatusText();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const opened = entries.find((entry) => entry.id === openedId);
  const part = (
    date: string,
    how: { weekday?: "short" | "long"; month?: "long"; day?: "numeric" },
  ) => format.dateTime(calendarDate(date), { ...how, timeZone: "UTC" });
  const isUp = (entry: ScheduledEntry) =>
    entry.dayId !== null && ["today", "inProgress"].includes(entryStatus(entry, today));
  const mainId = resuming ? null : entries.find(isUp)?.id;
  const row = (entry: ScheduledEntry) => {
    const { id, dayId, title, localDate } = entry;
    const status = entryStatus(entry, today);
    const day = days.find((one) => one.dayId === dayId);
    return (
      <WorkoutRow
        key={id}
        lead={{
          over: part(localDate, { weekday: "short" }),
          number: part(localDate, { day: "numeric" }),
          spoken: part(localDate, { weekday: "long", month: "long", day: "numeric" }),
        }}
        title={title}
        day={day}
        note={
          status === "upcoming" && day && !entry.movedFrom
            ? undefined
            : {
                text: statusText(status, entry.movedFrom),
                shown: <StatusLabel status={status} movedFrom={entry.movedFrom} />,
              }
        }
        onOpen={() => setOpenedId(id)}
        start={
          isUp(entry) && dayId
            ? {
                floating:
                  id !== mainId
                    ? undefined
                    : status === "today"
                      ? {
                          label: t("startWorkout"),
                          accessibilityLabel: t("startWorkoutLabel", { title }),
                        }
                      : {
                          label: tSchedule("resume"),
                          accessibilityLabel: tSchedule("resumeLabelFor", { title }),
                        },
                label: tSchedule(status === "today" ? "startLabelFor" : "resumeLabelFor", {
                  title,
                }),
                onPress: () => router.navigate(workoutPath(dayId, id)),
              }
            : undefined
        }
      />
    );
  };
  const inWeek = entries.filter(
    ({ localDate }) => localDate >= week.weekStart && localDate <= week.weekEnd,
  );
  const after = entries.filter(({ localDate }) => localDate > week.weekEnd);
  return (
    <View className="gap-5 lg:flex-row lg:gap-8">
      {inWeek.length > 0 && (
        <View className="lg:flex-share">
          <WorkoutList title={t("thisWeek")}>{inWeek.map(row)}</WorkoutList>
        </View>
      )}
      {after.length > 0 && (
        <View className="lg:flex-share">
          <WorkoutList title={t("nextWeek")}>{after.map(row)}</WorkoutList>
        </View>
      )}
      {opened && (
        <EntryPreview
          entry={opened}
          today={today}
          entries={entries}
          move={move}
          onClose={() => setOpenedId(null)}
        />
      )}
    </View>
  );
}

/** In rotation, the plan's days in order. Any of them can be trained next. */
function Rotation({
  overview: { days, dayCount, nextUp },
  resuming,
}: {
  overview: DeviceOverview;
  resuming: boolean;
}) {
  const t = useTranslations("PlanPage");
  const format = useFormatter();
  const desktop = useDesktop();
  const [opened, setOpened] = useState<DaySummary | null>(null);
  const place = ({ position }: DaySummary) =>
    t("dayOf", { position: position + 1, count: dayCount });
  const rows = days.map((day) => {
    const next = day.dayId === nextUp?.dayId;
    return (
      <WorkoutRow
        key={day.dayId}
        lead={{
          over: t("dayLead"),
          number: format.number(day.position + 1),
          spoken: place(day),
        }}
        title={day.title}
        day={day}
        note={next ? { text: t("nextUp") } : undefined}
        onOpen={() => setOpened(day)}
        start={
          next
            ? {
                floating: resuming
                  ? undefined
                  : {
                      label: t("startWorkout"),
                      accessibilityLabel: t("startWorkoutLabel", { title: day.title }),
                    },
                label: t("startDay", { title: day.title }),
                onPress: () => router.navigate(workoutPath(day.dayId)),
              }
            : undefined
        }
      />
    );
  });
  return (
    <>
      <WorkoutList title={t("rotation")} note={t("anyDay")}>
        {desktop ? <Grid>{rows}</Grid> : rows}
      </WorkoutList>
      {opened && (
        <WorkoutPreview
          workout={{ dayId: opened.dayId, title: opened.title, meta: place(opened) }}
          start={{
            label: t("startWorkout"),
            accessibilityLabel: t("startDay", { title: opened.title }),
          }}
          onClose={() => setOpened(null)}
        />
      )}
    </>
  );
}

function WorkoutList({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-3">
        <GroupLabel>{title}</GroupLabel>
        {note && <Text className="mx-1 text-sm text-muted-foreground">{note}</Text>}
      </View>
      <View className="-mx-1 gap-1 md:mx-0">{children}</View>
    </View>
  );
}

/**
 * One workout of the plan: when it is, the muscles it works, its name and length. The whole row
 * opens its exercises; the one that is up is a filled card with a round start button.
 */
function WorkoutRow({
  lead,
  title,
  day,
  note,
  onOpen,
  start,
}: {
  /** Its weekday over the date, or "Day" over its number. */
  lead: { over: string; number: string; spoken: string };
  title: string;
  /** Undefined once the day is gone from the plan: a finished workout. */
  day: DaySummary | undefined;
  note?: { text: string; shown?: ReactNode };
  onOpen: () => void;
  /** `floating` is what it says over the page, for the plan's one main action. */
  start?: {
    label: string;
    floating: { label: string; accessibilityLabel: string } | undefined;
    onPress: () => void;
  };
}) {
  const t = useTranslations("PlanPage");
  const tMuscles = useTranslations("Muscles");
  const colors = useColors();
  const beside = useBeside();
  const minutes = day && t("minutesShort", { minutes: day.estimatedMinutes });
  const muscles = (day?.muscleTags ?? [])
    .map((tag) => (isMuscle(tag) ? tMuscles(tag) : tag))
    .join(", ");
  const startButton = start && (
    <IconButton solid icon={Play} variant="primary" label={start.label} onPress={start.onPress} />
  );
  return (
    // Android would drop the round corners when the color comes later.
    <View collapsable={false} className={`rounded-[22px] ${start ? "bg-card" : ""}`}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={[lead.spoken, title, note?.text, minutes, muscles]
          .filter(Boolean)
          .join(", ")}
        onPress={onOpen}
        className={`min-h-18 flex-row items-center gap-3 rounded-[22px] py-2 pl-3 active:opacity-80 ${
          start ? "pr-17" : "pr-3"
        }`}
      >
        <View className="w-9 items-center">
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            className="text-sm text-muted-foreground"
          >
            {lead.over}
          </Text>
          <Text
            maxFontSizeMultiplier={1.2}
            style={tabular}
            className="text-xl leading-6 font-semibold text-foreground"
          >
            {lead.number}
          </Text>
        </View>
        <View className="h-[54px] w-18">{day && <MuscleFigure primary={day.muscleTags} />}</View>
        <View className="flex-1 gap-0.5">
          <Text
            numberOfLines={2}
            className="text-lg leading-6 font-semibold tracking-tight text-foreground"
          >
            {title}
          </Text>
          <View className="flex-row flex-wrap items-center gap-x-2">
            {note &&
              (note.shown ?? <Text className="text-sm text-muted-foreground">{note.text}</Text>)}
            {minutes && (
              <Text style={tabular} className="text-sm text-muted-foreground">
                {minutes}
              </Text>
            )}
          </View>
          {/* The picture in words, where there is room for it. */}
          {beside && muscles !== "" && (
            <Text numberOfLines={1} className="text-sm text-muted-foreground">
              {muscles}
            </Text>
          )}
        </View>
        {!start && <ChevronRight size={20} color={colors["muted-foreground"]} />}
      </Press>
      {start && (
        <View className="absolute top-0 right-3 bottom-0 justify-center" pointerEvents="box-none">
          {start.floating ? (
            <MainAction solid icon={Play} {...start.floating} onPress={start.onPress}>
              {startButton}
            </MainAction>
          ) : (
            startButton
          )}
        </View>
      )}
    </View>
  );
}
