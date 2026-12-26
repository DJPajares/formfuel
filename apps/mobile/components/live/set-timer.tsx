import { restSecondsLeft } from "@formfuel/shared";
import Check from "lucide-react-native/icons/check";
import Maximize2 from "lucide-react-native/icons/maximize-2";
import Minimize2 from "lucide-react-native/icons/minimize-2";
import Pause from "lucide-react-native/icons/pause";
import Play from "lucide-react-native/icons/play";
import RotateCcw from "lucide-react-native/icons/rotate-ccw";
import Timer from "lucide-react-native/icons/timer";
import { type ReactNode, useEffect, useState } from "react";
import { Modal, useWindowDimensions, View } from "react-native";
import { Text } from "../text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { cancelRestAlert, setRestAlert } from "../../lib/rest-alert";
import { useAlertState } from "../../lib/use-alert-state";
import { useBuzz } from "../../lib/use-buzz";
import { useCountdownBeeps } from "../../lib/use-countdown-beeps";
import { useNow } from "../../lib/use-now";
import { useBeside } from "../breakpoints";
import { Button, IconButton } from "../button";
import { type Color, useColors } from "../colors";
import { SpokenText } from "../spoken-text";
import { PopIn } from "../motion";
import { Ring } from "./ring";
import { clock } from "./words";

/** Seconds to get into position before a timed set starts. Skippable. */
const GET_READY_SECONDS = 5;

type Phase = "ready" | "running" | "paused" | "over";

const RING: Record<Phase, Color> = {
  ready: "foreground",
  running: "energy-ink",
  paused: "muted-foreground",
  over: "success",
};
const KICKER: Record<Phase, string> = {
  ready: "text-muted-foreground",
  running: "text-energy-ink",
  paused: "text-muted-foreground",
  over: "text-success",
};

/**
 * The timer of a timed set: a short count to get into position, then the set itself, filling the
 * screen so it is read from a mat. It can be minimized and keeps running. Both counts are worked
 * out from when the set starts, so a locked phone never drifts it.
 */
export function SetTimer({
  seconds,
  exerciseName,
  setName,
  onStart,
  onLog,
}: {
  seconds: number;
  exerciseName: string;
  setName: string;
  onStart: () => void;
  /** Logs the set, offered once the time is up. */
  onLog: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const beside = useBeside();
  const total = seconds * 1000;
  /** When the set started or will, or how much of it was done when it was paused. */
  const [timer, setTimer] = useState<
    (({ startsAt: number } | { pausedAfter: number }) & { setAt: number }) | null
  >(null);
  const [full, setFull] = useState(false);
  const startsAt = timer && "startsAt" in timer ? timer.startsAt : null;
  const endsAt = startsAt === null ? 0 : startsAt + total;
  // Never before the last tap: the clock stands still while nothing runs.
  const now = Math.max(useNow(endsAt, 100), timer?.setAt ?? 0);
  useCountdownBeeps(startsAt, seconds);
  useBuzz(endsAt > 0 && now >= endsAt, endsAt, useAlertState());

  const title = t("setOverTitle");
  useEffect(() => {
    if (!endsAt) return;
    setRestAlert({ endsAt, title, body: exerciseName });
    return cancelRestAlert;
  }, [endsAt, title, exerciseName]);

  const start = () => {
    onStart();
    const setAt = Date.now();
    setTimer({ startsAt: setAt + GET_READY_SECONDS * 1000, setAt });
    setFull(true);
  };
  const reset = () => {
    setTimer(null);
    setFull(false);
  };

  if (!timer) {
    return (
      // The set's time already shows above.
      <View className="flex-row">
        <Button large variant="secondary" icon={Play} label={t("setTimerStart")} onPress={start} />
      </View>
    );
  }

  const phase: Phase =
    startsAt === null ? "paused" : now >= endsAt ? "over" : now < startsAt ? "ready" : "running";
  const phaseEndsAt = phase === "ready" ? (startsAt ?? 0) : endsAt;
  const leftMs = "pausedAfter" in timer ? total - timer.pausedAfter : phaseEndsAt - now;
  const left =
    "pausedAfter" in timer ? Math.ceil(leftMs / 1000) : restSecondsLeft(phaseEndsAt, now);
  /** Goes on with this much of it done. */
  const goOn = (after: number) => {
    const setAt = Date.now();
    setTimer({ startsAt: setAt - after, setAt });
  };
  const pause = () => {
    if (startsAt === null) return;
    const setAt = Date.now();
    // Not past the end, when it is up but doesn't show it yet.
    setTimer({ pausedAfter: Math.min(total, Math.max(0, setAt - startsAt)), setAt });
  };
  const resume = () => "pausedAfter" in timer && goOn(timer.pausedAfter);

  return (
    <View
      className={`min-h-18 justify-center rounded-[28px] py-2.5 pr-2.5 pl-5 ${
        phase === "over" ? "bg-success/15" : "bg-surface"
      }`}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2.5">
        <View className="flex-row items-center gap-2.5">
          <Timer
            size={20}
            color={colors[phase === "over" ? "success" : "energy-ink"]}
            style={{ flexShrink: 0 }}
          />
          <Text
            accessibilityLabel={
              phase === "paused" ? `${clock(left)}, ${t("setTimerPaused")}` : undefined
            }
            className={`font-bold ${phase === "ready" ? "text-lg" : "text-2xl"} ${
              phase === "over"
                ? "text-success"
                : phase === "paused"
                  ? "text-muted-foreground"
                  : "text-foreground"
            }`}
          >
            {phase === "ready"
              ? t("setTimerGetReadyShort", { seconds: left })
              : phase === "over"
                ? t("setTimerDone")
                : clock(left)}
          </Text>
          {phase === "paused" && beside && (
            <Text className="text-sm font-semibold text-muted-foreground">
              {t("setTimerPaused")}
            </Text>
          )}
        </View>
        <View className="flex-row items-center gap-2">
          <IconButton
            variant="secondary"
            icon={RotateCcw}
            label={t("setTimerReset")}
            onPress={reset}
          />
          {phase === "running" && (
            <IconButton
              variant="secondary"
              icon={Pause}
              label={t("setTimerPause")}
              onPress={pause}
            />
          )}
          {phase === "paused" && (
            <IconButton
              variant="secondary"
              icon={Play}
              label={t("setTimerResume")}
              onPress={resume}
            />
          )}
          {phase === "over" ? null : beside ? (
            <Button
              fit
              variant="secondary"
              icon={Maximize2}
              label={t("setTimerFullScreen")}
              accessibilityLabel={t("setTimerFullScreenLabel")}
              onPress={() => setFull(true)}
            />
          ) : (
            <IconButton
              variant="secondary"
              icon={Maximize2}
              label={t("setTimerFullScreenLabel")}
              onPress={() => setFull(true)}
            />
          )}
        </View>
      </View>
      {full && (
        <FullScreen
          title={t("setSummary", { name: exerciseName, prescription: setName })}
          phase={phase}
          left={left}
          share={
            phase === "over" ? 1 : leftMs / (phase === "ready" ? GET_READY_SECONDS * 1000 : total)
          }
          seconds={seconds}
          onMinimize={() => setFull(false)}
        >
          {phase === "ready" ? (
            <>
              <Button large fit variant="secondary" label={t("setTimerCancel")} onPress={reset} />
              <Button
                large
                icon={Play}
                label={t("setTimerSkipCountdown")}
                onPress={() => goOn(0)}
              />
            </>
          ) : phase === "over" ? (
            <>
              <IconButton
                large
                variant="secondary"
                icon={RotateCcw}
                label={t("setTimerRestart")}
                onPress={start}
              />
              <Button
                large
                icon={Check}
                label={t("setTimerLog", { name: setName })}
                onPress={onLog}
              />
            </>
          ) : (
            <>
              <IconButton
                large
                variant="secondary"
                icon={RotateCcw}
                label={t("setTimerReset")}
                onPress={reset}
              />
              {phase === "paused" ? (
                <Button large icon={Play} label={t("setTimerResume")} onPress={resume} />
              ) : (
                <Button
                  large
                  variant="secondary"
                  icon={Pause}
                  label={t("setTimerPause")}
                  onPress={pause}
                />
              )}
            </>
          )}
        </FullScreen>
      )}
    </View>
  );
}

function FullScreen({
  title,
  phase,
  left,
  share,
  seconds,
  onMinimize,
  children,
}: {
  title: string;
  phase: Phase;
  left: number;
  share: number;
  seconds: number;
  onMinimize: () => void;
  /** Its two buttons, in thumb reach. */
  children: ReactNode;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const lying = width > height && height < 500;
  const size = Math.min(width * (lying ? 0.45 : 0.8), height * (lying ? 0.55 : 0.5), 448);
  const digits = size * (phase === "ready" ? 0.42 : left >= 3600 ? 0.16 : 0.24);
  return (
    <Modal statusBarTranslucent navigationBarTranslucent onRequestClose={onMinimize}>
      <View
        className="flex-1 bg-background"
        style={{
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 20,
          paddingLeft: insets.left + 16,
          paddingRight: insets.right + 16,
        }}
      >
        <View className="flex-row items-center gap-3">
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            className="flex-1 text-base font-semibold text-foreground"
          >
            {title}
          </Text>
          <IconButton icon={Minimize2} label={t("setTimerMinimize")} onPress={onMinimize} />
        </View>
        <View
          className={`flex-1 items-center gap-6 ${lying ? "flex-row justify-center" : "flex-col"}`}
        >
          <View className={`items-center justify-center gap-4 ${lying ? "" : "flex-1"}`}>
            <SpokenText urgent className={`text-center text-xl font-semibold ${KICKER[phase]}`}>
              {t(
                phase === "ready"
                  ? "setTimerGetReady"
                  : phase === "paused"
                    ? "setTimerPaused"
                    : phase === "over"
                      ? "setTimerDone"
                      : "setTimerGo",
              )}
            </SpokenText>
            <Ring share={share} size={size} color={RING[phase]}>
              {phase === "over" ? (
                <Check size={size * 0.36} strokeWidth={2.5} color={colors.success} />
              ) : (
                <>
                  <PopIn key={phase === "ready" ? left : phase}>
                    <Text
                      // Sized by the ring, not by the text setting: it is as big as it can be.
                      allowFontScaling={false}
                      style={{
                        fontSize: digits,
                        lineHeight: digits * 1.1,
                        fontVariant: ["tabular-nums"],
                      }}
                      className={`font-extrabold ${phase === "paused" ? "text-muted-foreground" : "text-foreground"}`}
                    >
                      {phase === "ready" ? left : clock(left)}
                    </Text>
                  </PopIn>
                  <Text
                    allowFontScaling={false}
                    style={{ fontSize: Math.max(14, size * 0.05) }}
                    className="text-center font-medium text-muted-foreground"
                  >
                    {phase === "ready"
                      ? t("setTimerGetReadyHint")
                      : t("setTimerOf", { total: clock(seconds) })}
                  </Text>
                </>
              )}
            </Ring>
          </View>
          <View className={`max-w-md flex-row gap-2 ${lying ? "w-80" : "w-full"}`}>{children}</View>
        </View>
      </View>
    </Modal>
  );
}
