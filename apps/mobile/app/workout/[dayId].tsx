import { useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "../../components/button";
import { useColors } from "../../components/colors";
import { LiveWorkout } from "../../components/live/live-workout";
import { Summary } from "../../components/live/summary";
import { Screen } from "../../components/screen";
import { Section } from "../../components/section";
import { useAccount } from "../../lib/account";
import { workoutPath } from "../../lib/dates";
import {
  discardWorkout,
  finishWorkout,
  useOpenWorkout,
  useWatchedWorkout,
  useWorkout,
} from "../../lib/live";
import { useWorkoutDay } from "../../lib/workout-days";
import type { Workout } from "../../lib/workouts";

export default function WorkoutScreen() {
  const { dayId, scheduled } = useLocalSearchParams<{ dayId: string; scheduled?: string }>();
  // Another day is another workout: nothing on screen carries over.
  return <WorkoutDay key={dayId} dayId={dayId} scheduledId={scheduled ?? null} />;
}

/** Live workout mode for a plan day (PRD §9), then its summary. */
function WorkoutDay({ dayId, scheduledId }: { dayId: string; scheduledId: string | null }) {
  const t = useTranslations("Live");
  const tStates = useTranslations("States");
  const router = useRouter();
  const colors = useColors();
  const { account, me } = useAccount();
  const clientId = account.id;
  const unit = me.data?.unitPreference ?? "kg";
  const [answer, retry] = useWorkoutDay(clientId, dayId);
  const open = useOpenWorkout(clientId);
  const asked = useWatchedWorkout(clientId);
  // The workout this screen showed, to tell when it closes, here or on another device.
  const [shownId, setShownId] = useState("");
  if (open?.session.planDayId === dayId && open.session.id !== shownId) setShownId(open.session.id);
  const shown = useWorkout(clientId, shownId);
  const closed = shownId !== "" && open?.session.id !== shownId;
  const [leaving, setLeaving] = useState(false);
  const leave = () => {
    setLeaving(true);
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };
  const toToday = <Button variant="secondary" label={t("backToToday")} onPress={leave} />;

  if (leaving) return <View className="flex-1 bg-background" />;
  // Another device's workout may be on its way: starting one here would split it.
  if (answer.kind === "loading" || (!open && !shownId && !asked)) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator
          accessibilityLabel={tStates("loading")}
          size="large"
          color={colors.primary}
        />
      </View>
    );
  }
  if (answer.kind === "missing") {
    if (open?.session.planDayId === dayId)
      return <OtherWorkout gone clientId={clientId} open={open} />;
    return (
      <Notice title={t("notFoundTitle")} body={t("notFoundBody")}>
        {toToday}
      </Notice>
    );
  }
  if (answer.kind === "failed") {
    return (
      <Notice title={t("loadFailedTitle")} body={t("loadFailedBody")}>
        {toToday}
        <Button label={tStates("retry")} onPress={retry} />
      </Notice>
    );
  }
  const { day } = answer;
  if (closed && shown?.session.completedAt) {
    return <Summary clientId={clientId} unit={unit} day={day} workout={shown} onDone={leave} />;
  }
  if (open && open.session.planDayId !== dayId) {
    return <OtherWorkout clientId={clientId} open={open} />;
  }
  if (closed) {
    return (
      <Notice title={t("cancelledElsewhereTitle")} body={t("cancelledElsewhereBody")}>
        {toToday}
      </Notice>
    );
  }
  if (day.exercises.length === 0) {
    return (
      <Notice title={t("emptyDayTitle")} body={t("emptyDayBody")}>
        {toToday}
      </Notice>
    );
  }
  return (
    <LiveWorkout
      clientId={clientId}
      unit={unit}
      day={day}
      scheduledId={scheduledId}
      workout={open}
      onLeave={leave}
    />
  );
}

function Notice({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <Screen>
      <Section title={title} body={body}>
        <View className="flex-row flex-wrap gap-2">{children}</View>
      </Section>
    </Screen>
  );
}

/**
 * Another day's workout is still open: resume, finish or cancel it first. One whose day left the
 * plan can't be shown, only finished or cancelled.
 */
function OtherWorkout({
  clientId,
  open,
  gone = false,
}: {
  clientId: string;
  open: Workout;
  gone?: boolean;
}) {
  const t = useTranslations("Live");
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const { id, planDayId, planDayTitle, scheduledWorkoutId } = open.session;
  const title = planDayTitle ?? t("untitled");
  const heading = t(gone ? "goneTitle" : "otherTitle");
  if (cancelling) {
    return (
      <Notice title={heading} body={t("cancelOtherConfirm", { title })}>
        <Button variant="outline" label={t("keepGoing")} onPress={() => setCancelling(false)} />
        <Button
          variant="danger"
          label={t("cancelWorkout")}
          onPress={() => discardWorkout(clientId, id)}
        />
      </Notice>
    );
  }
  return (
    <Notice title={heading} body={t(gone ? "goneBody" : "otherBody", { title })}>
      {planDayId && !gone && (
        <Button
          label={t("resumeOther")}
          onPress={() => router.replace(workoutPath(planDayId, scheduledWorkoutId))}
        />
      )}
      <Button
        variant="outline"
        label={t("finishOther")}
        onPress={() => finishWorkout(clientId, id)}
      />
      <Button variant="danger" label={t("cancelOther")} onPress={() => setCancelling(true)} />
    </Notice>
  );
}
