import { useRouter } from "expo-router";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Trash2 from "lucide-react-native/icons/trash-2";
import { useState } from "react";
import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import { useAccount } from "../lib/account";
import { workoutPath } from "../lib/dates";
import { discardWorkout, restartWorkout } from "../lib/live";
import { Button } from "./button";
import { MainAction } from "./main-action";
import type { Workout } from "../lib/workouts";
import { HERO_CARD, HERO_TITLE, HeroAction, StartAction } from "./today-hero";
import { SpokenText } from "./spoken-text";
import { SUMMARY_CARD } from "./summary";

/** The workout still open on this phone, to go on with it. */
export function ResumeCard({ workout }: { workout: Workout }) {
  const t = useTranslations("Live");
  const tToday = useTranslations("Today");
  const router = useRouter();
  const [asking, setAsking] = useState<"restart" | "cancel" | null>(null);
  const { account, overview } = useAccount();
  const planTitle = overview.data?.planTitle;
  const { id, planDayId, planDayTitle, scheduledWorkoutId } = workout.session;
  if (!planDayId) return null;
  const open = () => router.navigate(workoutPath(planDayId, scheduledWorkoutId));
  return (
    <View className={HERO_CARD}>
      <View className="grow justify-between gap-6">
        <View className="gap-2 px-1">
          <View className="flex-row items-center gap-2">
            <View className="size-2 rounded-full bg-warning" />
            <Text className="text-base font-medium text-warning">{tToday("inProgressBadge")}</Text>
          </View>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} className={HERO_TITLE}>
            {planDayTitle ?? t("untitled")}
          </Text>
          {planTitle && (
            <Text className="text-base text-muted-foreground">
              {tToday("planName", { title: planTitle })}
            </Text>
          )}
        </View>
        {asking ? (
          <View className="gap-3 rounded-2xl bg-surface-raised p-3.5">
            <SpokenText urgent className="text-sm font-medium text-foreground">
              {t(asking === "restart" ? "restartConfirmToday" : "cancelConfirmToday")}
            </SpokenText>
            <View className="flex-row gap-2">
              <Button variant="card" label={t("keepGoing")} onPress={() => setAsking(null)} />
              <Button
                variant="danger"
                label={t(asking === "restart" ? "restartWorkout" : "cancelWorkout")}
                onPress={() => {
                  setAsking(null);
                  if (asking === "cancel") return discardWorkout(account.id, id);
                  restartWorkout(account.id, id);
                  open();
                }}
              />
            </View>
          </View>
        ) : (
          <View className="gap-2">
            <StartAction label={t("resume")} onPress={open} />
            <HeroAction>
              <Button
                variant="secondary"
                icon={RotateCcw}
                label={t("restart")}
                accessibilityLabel={t("restartWorkout")}
                onPress={() => setAsking("restart")}
              />
              <Button
                variant="quietDanger"
                icon={Trash2}
                label={t("cancel")}
                accessibilityLabel={t("cancelWorkout")}
                onPress={() => setAsking("cancel")}
              />
            </HeroAction>
          </View>
        )}
      </View>
    </View>
  );
}

/** The same on a page that isn't about today: one line. */
export function ResumeRow({ workout }: { workout: Workout }) {
  const t = useTranslations("Live");
  const tSchedule = useTranslations("Schedule");
  const router = useRouter();
  const { planDayId, planDayTitle, scheduledWorkoutId } = workout.session;
  if (!planDayId) return null;
  const action = {
    label: tSchedule("resume"),
    accessibilityLabel: t("resume"),
    onPress: () => router.navigate(workoutPath(planDayId, scheduledWorkoutId)),
  };
  return (
    <View className={`flex-row items-center gap-3 ${SUMMARY_CARD}`}>
      <View className="size-2.5 rounded-full bg-warning" />
      <Text className="flex-1 text-base font-semibold text-card-foreground">
        {t("inProgress", { title: planDayTitle ?? t("untitled") })}
      </Text>
      <MainAction solid icon={Play} {...action}>
        <Button fit solid icon={Play} {...action} />
      </MainAction>
    </View>
  );
}
