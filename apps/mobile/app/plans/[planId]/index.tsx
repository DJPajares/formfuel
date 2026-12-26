import {
  duplicateDayDraft,
  estimateDayMinutes,
  hardSetCount,
  moveItem,
  PLAN_DAYS_MAX,
  type PlanDayDraft,
  restoreDay,
  uuidv7,
} from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import CalendarPlus from "lucide-react-native/icons/calendar-plus";
import Copy from "lucide-react-native/icons/copy";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useCallback, useRef, useState } from "react";
import { AccessibilityInfo, useWindowDimensions, View } from "react-native";
import { Text } from "../../../components/text";
import { useTranslations } from "use-intl";
import { SIDEBAR_WIDTH } from "../../../components/breakpoints";
import { Button, IconButton } from "../../../components/button";
import { SaveStatus, SaveWarning } from "../../../components/editor/save-status";
import { TitleFields } from "../../../components/editor/title-fields";
import { WorkoutEditor } from "../../../components/editor/workout-editor";
import { MoreMenu } from "../../../components/more-menu";
import { NoticeBar } from "../../../components/notice-bar";
import { CalendarSheet } from "../../../components/plans/calendar-sheet";
import { DeleteSheet } from "../../../components/plans/delete-sheet";
import { MuscleOverview, MuscleStrip } from "../../../components/plans/muscle-overview";
import { usePlanEditing } from "../../../components/plans/plan-context";
import { ScheduleCard } from "../../../components/plans/schedule-card";
import { WorkoutList, WorkoutTabs } from "../../../components/plans/workout-nav";
import { Screen } from "../../../components/screen";
import { Section } from "../../../components/section";
import { useAccount } from "../../../lib/account";
import { useUnit } from "../../../lib/exercises";
import { copyPlan, deletePlan } from "../../../lib/plans";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/plans"));

/**
 * One plan (PRD §6.1): what it is for, how often it is done, and its workouts, one of them open.
 * They are tabs above it on phones and tablets, and a list beside it on wider screens.
 */
export default function PlanScreen() {
  const t = useTranslations("Plan");
  const tWorkout = useTranslations("PlanWorkout");
  const { account } = useAccount();
  const { draft, library, state, version, change, save, abandon, notice, say } = usePlanEditing();
  const unit = useUnit();
  const wide = useWindowDimensions().width >= SIDEBAR_WIDTH;
  const [open, setOpen] = useState<"calendar" | "delete" | null>(null);
  const [copying, setCopying] = useState(false);
  const [dayId, setDayId] = useState<string | null>(null);
  const { id: planId, days } = draft;
  const index = Math.max(
    0,
    days.findIndex(({ clientId }) => clientId === dayId),
  );
  const day = days[index];
  const canAdd = days.length < PLAN_DAYS_MAX;

  /** False once something else is opened, also while that is still sliding in. */
  const here = useRef(false);
  useFocusEffect(
    useCallback(() => {
      here.current = true;
      return () => {
        here.current = false;
      };
    }, []),
  );

  function select(id: string) {
    say(null);
    setDayId(id);
  }

  function addDay() {
    const added: PlanDayDraft = {
      clientId: uuidv7(),
      title: t("defaultTitle", { number: days.length + 1 }),
      description: "",
      exercises: [],
    };
    // A quick second tap can't go past the most a plan holds.
    change((plan) =>
      plan.days.length < PLAN_DAYS_MAX ? { ...plan, days: [...plan.days, added] } : plan,
    );
    select(added.clientId);
  }

  async function duplicate() {
    setCopying(true);
    say(null);
    try {
      if (!(await save())) return say({ text: t("needsSave") });
      const title = t("copyTitle", { title: draft.title.trim() }).slice(0, 120);
      const copyId = await copyPlan(account.id, planId, title);
      // They went elsewhere meanwhile: the copy waits in the list.
      if (!here.current) return;
      router.replace({ pathname: "/plans/[planId]", params: { planId: copyId } });
    } catch {
      say({ text: t("duplicateFailed") });
    } finally {
      setCopying(false);
    }
  }

  function changeDay(id: string, updater: (day: PlanDayDraft) => PlanDayDraft) {
    change((plan) => ({
      ...plan,
      days: plan.days.map((other) => (other.clientId === id ? updater(other) : other)),
    }));
  }

  const nameOf = (one: PlanDayDraft) => one.title.trim() || t("untitledDay");

  function moveDay(from: number, direction: -1 | 1) {
    const moved = days[from]!;
    // It stays the open one.
    setDayId(moved.clientId);
    change((plan) => ({ ...plan, days: moveItem(plan.days, from, from + direction) }));
    AccessibilityInfo.announceForAccessibility(
      t("moved", { name: nameOf(moved), position: from + direction + 1 }),
    );
  }

  function duplicateDay(source: PlanDayDraft) {
    const copy = duplicateDayDraft(source, t("copyTitle", { title: nameOf(source) }).slice(0, 120));
    change((plan) => restoreDay(plan, copy, index + 1));
    setDayId(copy.clientId);
    say({ text: tWorkout("copied", { title: copy.title }) });
  }

  function removeDay(gone: PlanDayDraft) {
    setDayId((days[index + 1] ?? days[index - 1])?.clientId ?? null);
    change((plan) => ({
      ...plan,
      days: plan.days.filter(({ clientId }) => clientId !== gone.clientId),
    }));
    const title = nameOf(gone);
    say({
      text: tWorkout("deleted", { title }),
      undo: () => {
        change((plan) => restoreDay(plan, gone, index));
        setDayId(gone.clientId);
        say({ text: tWorkout("putBack", { title }) });
      },
    });
  }

  const actions = (
    <View className="flex-row items-center gap-2">
      <Button
        small
        fit
        icon={CalendarPlus}
        label={t("addToCalendar")}
        disabled={!day}
        onPress={() => {
          say(null);
          setOpen("calendar");
        }}
      />
      <MoreMenu
        outlined
        label={t("planMenu")}
        items={[
          {
            icon: Copy,
            label: t(copying ? "duplicating" : "duplicate"),
            disabled: copying,
            onPress: () => void duplicate(),
          },
          {
            icon: Trash2,
            label: t("delete"),
            danger: true,
            onPress: () => setOpen("delete"),
          },
        ]}
      />
    </View>
  );
  const top = (
    <View className="gap-3">
      <View className="md:flex-row md:items-start md:gap-3">
        <View className="-ml-3 flex-row md:ml-0">
          <IconButton icon={ArrowLeft} label={t("back")} onPress={leave} />
        </View>
        <View className="md:flex-share">
          <TitleFields
            large
            title={draft.title}
            description={draft.description}
            words={{
              title: t("titleLabel"),
              description: t("descriptionLabel"),
              rename: t("renamePlan"),
              describe: t("addPlanDescription"),
            }}
            between={<SaveStatus state={state} />}
            onTitle={(title) => change((plan) => ({ ...plan, title }))}
            onDescription={(description) => change((plan) => ({ ...plan, description }))}
          />
        </View>
        {wide && actions}
      </View>
      {!wide && actions}
    </View>
  );
  const warning = (
    <>
      <SaveWarning state={state} onRetry={() => void save()} />
      {notice && <NoticeBar notice={notice} onDismiss={() => say(null)} />}
    </>
  );
  const nav = { days, activeId: day?.clientId ?? "", canAdd, onSelect: select, onAdd: addDay };
  const schedule = <ScheduleCard draft={draft} change={change} />;

  return (
    <>
      {day ? (
        <WorkoutEditor
          key={version}
          top={
            wide ? (
              top
            ) : (
              <>
                {top}
                <View className="gap-3">
                  <WorkoutTabs {...nav} />
                  {schedule}
                  <MuscleStrip dayId={day.clientId} />
                </View>
              </>
            )
          }
          aside={
            wide && (
              <>
                <WorkoutList {...nav} />
                {schedule}
                <MuscleOverview dayId={day.clientId} />
              </>
            )
          }
          header={
            <View className="flex-row items-start gap-1">
              <View className="flex-1">
                <TitleFields
                  // Another workout's description starts closed.
                  key={day.clientId}
                  title={day.title}
                  description={day.description}
                  words={{
                    title: tWorkout("titleLabel"),
                    description: tWorkout("descriptionLabel"),
                    rename: t("renameWorkout", { title: nameOf(day) }),
                    describe: t("addWorkoutNote"),
                  }}
                  between={<DayStats day={day} />}
                  onTitle={(title) => changeDay(day.clientId, (last) => ({ ...last, title }))}
                  onDescription={(description) =>
                    changeDay(day.clientId, (last) => ({ ...last, description }))
                  }
                />
              </View>
              <MoreMenu
                label={t("workoutMenu", { title: nameOf(day) })}
                items={[
                  {
                    icon: Copy,
                    label: t("duplicateWorkout"),
                    disabled: !canAdd,
                    onPress: () => duplicateDay(day),
                  },
                  {
                    icon: ArrowUp,
                    label: t("moveWorkoutEarlier"),
                    disabled: index === 0,
                    onPress: () => moveDay(index, -1),
                  },
                  {
                    icon: ArrowDown,
                    label: t("moveWorkoutLater"),
                    disabled: index === days.length - 1,
                    onPress: () => moveDay(index, 1),
                  },
                  {
                    icon: Trash2,
                    label: t("deleteWorkout"),
                    danger: true,
                    onPress: () => removeDay(day),
                  },
                ]}
              />
            </View>
          }
          warning={warning}
          exercises={day.exercises}
          library={library}
          unit={unit}
          clientId={null}
          update={(updater) =>
            changeDay(day.clientId, (last) => ({ ...last, exercises: updater(last.exercises) }))
          }
        />
      ) : (
        <Screen footer={(notice || (state !== "saved" && state !== "saving")) && warning}>
          {top}
          <Section title={t("emptyDayTitle")} body={t("emptyDayBody")}>
            <View className="flex-row">
              <Button fit icon={Plus} label={t("addFirstDay")} onPress={addDay} />
            </View>
          </Section>
        </Screen>
      )}
      {open === "calendar" && (
        <CalendarSheet planId={planId} save={save} onClose={() => setOpen(null)} />
      )}
      {open === "delete" && (
        <DeleteSheet
          title={draft.title.trim()}
          onDelete={async () => {
            await deletePlan(account.id, planId);
            AccessibilityInfo.announceForAccessibility(t("deleted", { title: draft.title.trim() }));
            abandon(leave);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function DayStats({ day: { exercises } }: { day: PlanDayDraft }) {
  const t = useTranslations("Editor");
  return (
    <Text className="text-sm text-muted-foreground">
      {t("stats", {
        exercises: exercises.length,
        sets: hardSetCount(exercises),
        minutes: estimateDayMinutes(exercises),
      })}
    </Text>
  );
}
