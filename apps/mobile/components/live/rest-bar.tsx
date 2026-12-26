import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import Zap from "lucide-react-native/icons/zap";
import { useEffect } from "react";
import { AccessibilityInfo, Linking, Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "../text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { type AlertState, askForExactAlerts } from "../../lib/rest-alert";
import { prepareSounds } from "../../lib/sounds";
import { useBuzz } from "../../lib/use-buzz";
import { useNow } from "../../lib/use-now";
import { useScrollbar } from "../../lib/use-scrollbar";
import type { RestTimer } from "../../lib/workouts";
import { Button } from "../button";
import { useColors } from "../colors";
import { Enter, Pulse } from "../motion";
import { Ring } from "./ring";
import { clock } from "./words";

/** The set after the rest, in words. */
export type UpNext = { exercise: string; set: string; reading: string; rir: string | null };

/** The rest timer (PRD §9.1): a countdown with +15 s and skip, and a full screen when it's over. */
export function RestBar({
  rest,
  upNext,
  alerts,
  onExtend,
  onDone,
}: {
  rest: RestTimer;
  /** Null once every set is done. */
  upNext: UpNext | null;
  alerts: AlertState | null;
  onExtend: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("Live");
  const colors = useColors();
  const now = useNow(rest.endsAt);
  const left = restSecondsLeft(rest.endsAt, now);

  const over = left === 0;
  useEffect(prepareSounds, []);
  useBuzz(over, rest.endsAt, alerts);

  if (over) return <RestOver active={rest.active} upNext={upNext} onDone={onDone} />;
  return (
    <Enter y={16} className="gap-3 rounded-2xl border-2 border-energy/40 bg-surface p-3">
      <Pulse
        scale={[1, 1]}
        opacity={[0.2, 0.9]}
        style={{ margin: -2, borderWidth: 2, borderRadius: 16, borderColor: colors.energy }}
      />
      <View className="gap-3 md:flex-row md:items-center">
        <View className="flex-row items-center gap-3 md:flex-share">
          <View>
            <Pulse
              scale={[0.94, 1.2]}
              opacity={[0.05, 0.16]}
              style={{ borderRadius: 28, backgroundColor: colors.energy }}
            />
            <Ring share={left / rest.seconds} size={56}>
              <Zap size={20} color={colors["energy-ink"]} />
            </Ring>
          </View>
          <View className="flex-1">
            <Text numberOfLines={1} className="text-sm font-semibold text-energy-ink">
              {t(rest.active ? "restActive" : "restRecovering")}
            </Text>
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-5xl leading-none font-bold text-foreground"
            >
              {clock(left)}
            </Text>
            <Text numberOfLines={1} className="mt-1 text-sm text-muted-foreground">
              {upNext
                ? t("upNext", {
                    summary: `${upNext.exercise}, ${t("setSummary", { name: upNext.set, prescription: upNext.reading })}`,
                  })
                : t("allSetsDone")}
            </Text>
          </View>
        </View>
        <View className="flex-row gap-2 md:w-64">
          <Button
            variant="outline"
            label={t("restExtend", { seconds: REST_EXTEND_SECONDS })}
            onPress={onExtend}
          />
          <Button label={t("restSkip")} accessibilityLabel={t("restSkipLabel")} onPress={onDone} />
        </View>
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
    <View className="flex-row items-center gap-3 border-t border-border pt-3">
      <Text className="flex-1 text-sm text-warning">{t(off ? "alertsOff" : "alertsLate")}</Text>
      <View className="w-48 flex-row">
        <Button
          variant="outline"
          label={t(off ? "alertsOffAllow" : "alertsLateAllow")}
          onPress={() =>
            void (off ? Linking.openSettings() : askForExactAlerts()).catch(() => undefined)
          }
        />
      </View>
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
          <Text className="text-sm font-bold tracking-widest text-energy-foreground uppercase">
            {t(active ? "restOverKickerActive" : "restOverKicker")}
          </Text>
          <Text className="text-center text-3xl font-extrabold text-energy-foreground">
            {upNext ? upNext.exercise : t("allSetsDone")}
          </Text>
          {upNext && (
            <View className="w-full max-w-sm items-center gap-1 rounded-3xl border border-energy-foreground/20 bg-energy-foreground/10 px-6 py-4">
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
