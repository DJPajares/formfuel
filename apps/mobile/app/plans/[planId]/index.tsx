import {
  DESCRIPTION_MAX,
  estimateDayMinutes,
  moveItem,
  PLAN_DAYS_MAX,
  type PlanDayDraft,
  uuidv7,
} from "@formfuel/shared";
import { router, useFocusEffect } from "expo-router";
import ArrowDown from "lucide-react-native/icons/arrow-down";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Check from "lucide-react-native/icons/check";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Copy from "lucide-react-native/icons/copy";
import ListOrdered from "lucide-react-native/icons/list-ordered";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useCallback, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, IconButton } from "../../../components/button";
import { useColors } from "../../../components/colors";
import { SaveStatus, SaveWarning } from "../../../components/editor/save-status";
import { FieldError, INPUT } from "../../../components/field";
import { NoticeBar } from "../../../components/notice-bar";
import { CalendarSheet } from "../../../components/plans/calendar-sheet";
import { MuscleOverview } from "../../../components/plans/muscle-overview";
import { usePlanEditing } from "../../../components/plans/plan-context";
import { ScheduleCard } from "../../../components/plans/schedule-card";
import { Screen } from "../../../components/screen";
import { Sheet } from "../../../components/sheet";
import { useAccount } from "../../../lib/account";
import { copyPlan, deletePlan } from "../../../lib/plans";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/plans"));

/** A plan's own page: what it is for, how often it is done, and its workouts in order. */
export default function PlanScreen() {
  const t = useTranslations("Plan");
  const { account } = useAccount();
  const { draft, state, change, save, abandon, notice, say } = usePlanEditing();
  const [open, setOpen] = useState<"calendar" | "delete" | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [copying, setCopying] = useState(false);
  const { id: planId, days } = draft;
  const reordering = ordering && days.length > 1;
  const full = days.length >= PLAN_DAYS_MAX;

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

  function openDay(dayId: string) {
    if (!here.current) return;
    here.current = false;
    say(null);
    router.push({ pathname: "/plans/[planId]/[dayId]", params: { planId, dayId } });
  }

  function addDay() {
    // A second tap would add another.
    if (!here.current) return;
    const day: PlanDayDraft = {
      clientId: uuidv7(),
      title: t("defaultTitle", { number: days.length + 1 }),
      description: "",
      exercises: [],
    };
    change((plan) => ({ ...plan, days: [...plan.days, day] }));
    // It is empty: its exercises come next.
    openDay(day.clientId);
  }

  function move(index: number, direction: -1 | 1) {
    change((plan) => ({ ...plan, days: moveItem(plan.days, index, index + direction) }));
    AccessibilityInfo.announceForAccessibility(
      t("moved", {
        name: days[index]!.title || t("untitledDay"),
        position: index + direction + 1,
      }),
    );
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

  return (
    <>
      <Screen
        footer={
          <>
            <SaveWarning state={state} onRetry={() => void save()} />
            {notice && <NoticeBar notice={notice} onDismiss={() => say(null)} />}
            <View className="flex-row gap-3">
              <Button
                large
                variant={days.length > 0 ? "outline" : "primary"}
                label={t("addWorkout")}
                disabled={full}
                onPress={addDay}
              />
              {days.length > 0 && (
                <Button
                  large
                  label={t("addToCalendar")}
                  onPress={() => {
                    say(null);
                    setOpen("calendar");
                  }}
                />
              )}
            </View>
          </>
        }
      >
        <View className="flex-row items-center gap-2">
          <IconButton icon={ChevronLeft} label={t("back")} onPress={leave} />
          <Text accessibilityRole="header" className="flex-1 text-lg font-bold text-foreground">
            {t("heading")}
          </Text>
          <SaveStatus state={state} />
        </View>
        <View className="gap-2">
          <TextInput
            accessibilityLabel={t("titleLabel")}
            placeholder={t("titleLabel")}
            value={draft.title}
            maxLength={120}
            returnKeyType="done"
            onChangeText={(title) => change((plan) => ({ ...plan, title }))}
            className={`${INPUT} py-3 text-xl font-bold ${draft.title.trim() ? "" : "border-danger"}`}
          />
          <TextInput
            accessibilityLabel={t("descriptionLabel")}
            placeholder={t("descriptionLabel")}
            value={draft.description}
            maxLength={DESCRIPTION_MAX}
            multiline
            onChangeText={(description) => change((plan) => ({ ...plan, description }))}
            className={`${INPUT} py-3`}
          />
        </View>
        <View className="gap-2">
          <View className="min-h-12 flex-row items-center justify-between">
            <Text accessibilityRole="header" className="text-lg font-semibold text-foreground">
              {t("workouts")}
            </Text>
            {days.length > 1 && (
              <View className="flex-row">
                <Button
                  variant={reordering ? "secondary" : "ghost"}
                  icon={reordering ? Check : ListOrdered}
                  label={t(reordering ? "reorderDone" : "reorder")}
                  onPress={() => setOrdering(!reordering)}
                />
              </View>
            )}
          </View>
          {days.length === 0 && (
            <Text className="text-base text-muted-foreground">{t("emptyBody")}</Text>
          )}
          {days.map((day, index) => (
            <DayRow
              key={day.clientId}
              day={day}
              number={index + 1}
              moving={
                reordering
                  ? {
                      first: index === 0,
                      last: index === days.length - 1,
                      go: (direction) => move(index, direction),
                    }
                  : null
              }
              onPress={() => openDay(day.clientId)}
            />
          ))}
          {full && (
            <Text className="text-sm text-muted-foreground">
              {t("full", { max: PLAN_DAYS_MAX })}
            </Text>
          )}
        </View>
        <ScheduleCard draft={draft} change={change} />
        {days.some((day) => day.exercises.length > 0) && <MuscleOverview draft={draft} />}
        <View className="flex-row gap-3">
          <Button
            variant="danger"
            icon={Trash2}
            label={t("delete")}
            onPress={() => setOpen("delete")}
          />
          <Button
            variant="outline"
            icon={Copy}
            label={t(copying ? "duplicating" : "duplicate")}
            disabled={copying}
            onPress={() => void duplicate()}
          />
        </View>
      </Screen>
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

function DayRow({
  day,
  number,
  moving,
  onPress,
}: {
  day: PlanDayDraft;
  number: number;
  /** Set while reordering: buttons that move it, instead of opening it. */
  moving: { first: boolean; last: boolean; go: (direction: -1 | 1) => void } | null;
  onPress: () => void;
}) {
  const t = useTranslations("Plan");
  const colors = useColors();
  const name = day.title.trim() || t("untitledDay");
  const count = day.exercises.length;
  const text = (
    <>
      <View className="size-9 items-center justify-center rounded-full bg-surface-raised">
        <Text className="text-sm font-bold text-foreground">{number}</Text>
      </View>
      <View className="flex-1">
        <Text className="text-base font-semibold text-foreground">{name}</Text>
        <Text className="text-sm text-muted-foreground">
          {count === 0
            ? t("dayEmpty")
            : t("dayMeta", { count, minutes: estimateDayMinutes(day.exercises) })}
        </Text>
      </View>
    </>
  );
  const box =
    "min-h-16 flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-3";
  if (moving) {
    return (
      <View className={box}>
        {text}
        <IconButton
          icon={ArrowUp}
          label={t("moveUp", { name })}
          disabled={moving.first}
          onPress={() => moving.go(-1)}
        />
        <IconButton
          icon={ArrowDown}
          label={t("moveDown", { name })}
          disabled={moving.last}
          onPress={() => moving.go(1)}
        />
      </View>
    );
  }
  return (
    <Pressable accessibilityRole="link" onPress={onPress} className={`${box} active:opacity-80`}>
      {text}
      <ChevronRight size={20} color={colors["muted-foreground"]} />
    </Pressable>
  );
}

function DeleteSheet({
  title,
  onDelete,
  onClose,
}: {
  title: string;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations("Plan");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <Sheet
      title={t("deleteTitle", { title })}
      description={t("deleteBody")}
      closeLabel={t("cancel")}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {failed && <FieldError>{t("deleteFailed")}</FieldError>}
      <View className="flex-row gap-3">
        <Button variant="outline" label={t("cancel")} disabled={busy} onPress={onClose} />
        <Button
          variant="danger"
          label={t(busy ? "deleting" : "delete")}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setFailed(false);
            onDelete().catch(() => {
              setFailed(true);
              setBusy(false);
            });
          }}
        />
      </View>
    </Sheet>
  );
}
