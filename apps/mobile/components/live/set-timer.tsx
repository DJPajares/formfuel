import { restSecondsLeft } from "@formfuel/shared";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import X from "lucide-react-native/icons/x";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { cancelRestAlert, setRestAlert } from "../../lib/rest-alert";
import { useAlertState } from "../../lib/use-alert-state";
import { useBuzz } from "../../lib/use-buzz";
import { useNow } from "../../lib/use-now";
import { Button } from "../button";
import { Ring } from "./ring";
import { clock } from "./words";

/** Seconds to get into position before a timed set starts. Skippable. */
const GET_READY_SECONDS = 5;

/**
 * The timer of a timed set: a short count to get into position, then the set itself. Both are
 * worked out from when the set starts, so a locked phone never drifts it.
 */
export function SetTimer({
  seconds,
  exerciseName,
  onStart,
}: {
  seconds: number;
  exerciseName: string;
  onStart: () => void;
}) {
  const t = useTranslations("Live");
  const [startsAt, setStartsAt] = useState<number | null>(null);
  const endsAt = startsAt === null ? 0 : startsAt + seconds * 1000;
  const now = useNow(endsAt);
  useBuzz(endsAt > 0 && now >= endsAt, endsAt, useAlertState());

  const title = t("setOverTitle");
  useEffect(() => {
    if (!endsAt) return;
    setRestAlert({ endsAt, title, body: exerciseName });
    return cancelRestAlert;
  }, [endsAt, title, exerciseName]);

  if (startsAt === null) {
    return (
      <View className="flex-row">
        <Button
          variant="secondary"
          icon={Play}
          label={t("setTimerStart")}
          onPress={() => {
            onStart();
            setStartsAt(Date.now() + GET_READY_SECONDS * 1000);
          }}
        />
      </View>
    );
  }

  const ready = now < startsAt;
  const over = now >= endsAt;
  const left = restSecondsLeft(ready ? startsAt : endsAt, now);
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-4">
        <Ring share={ready ? left / GET_READY_SECONDS : left / seconds} size={72}>
          <Text className="text-base font-bold text-foreground">{ready ? left : null}</Text>
        </Ring>
        <View className="flex-1">
          <Text
            accessibilityLiveRegion="polite"
            className="text-base font-semibold text-energy-ink"
          >
            {ready ? t("setTimerGetReady") : over ? t("setTimerDone") : exerciseName}
          </Text>
          <Text className="text-4xl font-bold text-foreground">
            {clock(ready ? seconds : left)}
          </Text>
          <Text className="text-sm text-muted-foreground">
            {ready ? t("setTimerGetReadyHint") : t("setTimerOf", { total: clock(seconds) })}
          </Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        {ready && (
          <Button
            variant="secondary"
            label={t("setTimerSkipCountdown")}
            onPress={() => setStartsAt(Date.now())}
          />
        )}
        <Button
          variant="outline"
          icon={over ? RotateCcw : X}
          label={t(over ? "setTimerRestart" : "setTimerCancel")}
          onPress={() => setStartsAt(null)}
        />
      </View>
    </View>
  );
}
