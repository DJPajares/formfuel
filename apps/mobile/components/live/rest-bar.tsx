import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import Zap from "lucide-react-native/icons/zap";
import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "../text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { type AlertState, askForExactAlerts } from "../../lib/rest-alert";
import { prepareSounds } from "../../lib/sounds";
import { useBuzz } from "../../lib/use-buzz";
import { useNow } from "../../lib/use-now";
import { useScrollbar } from "../../lib/use-scrollbar";
import type { RestTimer } from "../../lib/workouts";
import { NARROW_WIDTH } from "../breakpoints";
import { Button } from "../button";
import { useColors } from "../colors";
import { Enter, Pulse } from "../motion";
import { Press } from "../press";
import { clock } from "./words";

/** The set after the rest, in words. */
export type UpNext = { exercise: string; set: string; reading: string; rir: string | null };

/** The rest timer (PRD §9.1): a filled bar that drains as it runs, with +15 s
 * and skip, and a full screen when it is over. */
export function RestBar({
  rest,
  upNext,
  alerts,
  onExtend,
  onOver,
  onDone,
}: {
  rest: RestTimer;
  /** Null once every set is done. */
  upNext: UpNext | null;
  alerts: AlertState | null;
  onExtend: () => void;
  /** Its time is up. */
  onOver: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("Live");
  const { width } = useWindowDimensions();
  const now = useNow(rest.endsAt);
  const left = restSecondsLeft(rest.endsAt, now);

  const over = left === 0;
  useEffect(prepareSounds, []);
  useBuzz(over, rest.endsAt, alerts);
  const latestOver = useRef(onOver);
  useEffect(() => {
    latestOver.current = onOver;
  });
  useEffect(() => {
    if (over) latestOver.current();
  }, [over]);

  if (over) return <RestOver active={rest.active} upNext={upNext} onDone={onDone} />;
  const next = upNext
    ? t("upNext", {
        summary: `${upNext.exercise}, ${t("setSummary", { name: upNext.set, prescription: upNext.reading })}`,
      })
    : t("allSetsDone");
  const long = left >= 600;
  return (
    <Enter y={10} className="gap-2">
      <View className="min-h-19 flex-row items-center gap-2 overflow-hidden rounded-[28px] bg-energy py-2.5 pr-2.5 pl-4 sm:pl-5">
        {/* The time that has passed, darkening the bar from the right. */}
        <View
          pointerEvents="none"
          className="absolute inset-y-0 right-0 bg-energy-foreground/15"
          style={{ width: `${(1 - Math.min(1, left / Math.max(1, rest.seconds))) * 100}%` }}
        />
        <View
          accessible
          accessibilityLabel={[
            t("restLabel"),
            clock(left),
            ...(rest.active ? [t("restActive")] : []),
            next,
          ].join(", ")}
          className="flex-1"
        >
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.2}
            style={{ fontVariant: ["tabular-nums"] }}
            className={`leading-[1.1] font-bold tracking-tighter text-energy-foreground sm:text-5xl ${
              long ? "text-3xl" : width < NARROW_WIDTH ? "text-4xl" : "text-5xl"
            }`}
          >
            {clock(left)}
          </Text>
          {rest.active && (
            <Text className="text-sm leading-tight font-medium text-energy-foreground">
              {t("restActive")}
            </Text>
          )}
          <Text
            numberOfLines={1}
            className="hidden text-sm font-medium text-energy-foreground sm:flex"
          >
            {next}
          </Text>
        </View>
        <Press
          accessibilityRole="button"
          onPress={onExtend}
          className="min-h-14 min-w-14 items-center justify-center rounded-full px-2 active:opacity-80"
        >
          <Text className="text-base font-semibold text-energy-foreground">
            {t("restExtend", { seconds: REST_EXTEND_SECONDS })}
          </Text>
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel={t("restSkipLabel")}
          onPress={onDone}
          className="min-h-14 items-center justify-center rounded-full bg-energy-foreground px-5 active:opacity-80"
        >
          <Text className="text-base font-semibold text-energy">{t("restSkip")}</Text>
        </Press>
      </View>
      {(alerts === "late" || alerts === "off") && <AlertHelp alerts={alerts} />}
    </Enter>
  );
}

/** Android leaves exact alarms off, and then an alert can come over a minute late (ADR 0004). */
function AlertHelp({ alerts }: { alerts: "late" | "off" }) {
  const t = useTranslations("Live");
  const off = alerts === "off";
  return (
    <View className="flex-row items-center gap-2 pl-4">
      <Text className="flex-1 text-sm text-warning">{t(off ? "alertsOff" : "alertsLate")}</Text>
      <Button
        fit
        variant="quiet"
        label={t(off ? "alertsOffAllow" : "alertsLateAllow")}
        onPress={() =>
          void (off ? Linking.openSettings() : askForExactAlerts()).catch(() => undefined)
        }
      />
    </View>
  );
}

/** Fills the screen, so it is seen from a bench. A tap anywhere closes it. */
function RestOver({
  active,
  upNext,
  onDone,
}: {
  active: boolean;
  upNext: UpNext | null;
  onDone: () => void;
}) {
  const t = useTranslations("Live");
  const insets = useSafeAreaInsets();
  const bar = useScrollbar();
  const colors = useColors();
  const spoken = [
    t(active ? "restOverKickerActive" : "restOverKicker"),
    ...(upNext ? [upNext.exercise, upNext.set, upNext.reading] : [t("allSetsDone")]),
  ].join(". ");
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);
  return (
    <Modal
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onDone}
    >
      <ScrollView
        {...bar}
        className="flex-1 bg-energy"
        contentContainerClassName="grow"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onDone}
          className="grow items-center justify-center gap-6 p-6"
        >
          <View className="size-20 items-center justify-center">
            <Pulse
              scale={[1, 1.28]}
              opacity={[0.07, 0.14]}
              style={{ borderRadius: 40, backgroundColor: colors["energy-foreground"] }}
            />
            <View className="size-16 items-center justify-center rounded-full bg-energy-foreground/15">
              <Zap size={32} color={colors["energy-foreground"]} />
            </View>
          </View>
          <Text className="text-center text-lg font-semibold text-energy-foreground">
            {t(active ? "restOverKickerActive" : "restOverKicker")}
          </Text>
          <Text className="text-center text-3xl font-extrabold text-energy-foreground">
            {upNext ? upNext.exercise : t("allSetsDone")}
          </Text>
          {upNext && (
            <View className="w-full max-w-sm items-center gap-1 rounded-3xl bg-energy-foreground/12 px-6 py-4">
              <Text className="text-sm font-semibold text-energy-foreground">
                {upNext.rir ? t("restOverMeta", { set: upNext.set, rir: upNext.rir }) : upNext.set}
              </Text>
              <Text className="text-center text-3xl font-extrabold text-energy-foreground">
                {upNext.reading}
              </Text>
            </View>
          )}
          <View className="rounded-full bg-energy-foreground/15 px-5 py-2.5">
            <Text className="text-sm font-semibold text-energy-foreground">{t("restOverTap")}</Text>
          </View>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}
