import { REST_EXTEND_SECONDS, restSecondsLeft } from "@formfuel/shared";
import Zap from "lucide-react-native/icons/zap";
import { useEffect } from "react";
import { Linking, Modal, Pressable, ScrollView, Text, Vibration, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { type AlertState, askForExactAlerts } from "../../lib/rest-alert";
import { useNow } from "../../lib/use-now";
import type { RestTimer } from "../../lib/workouts";
import { Button } from "../button";
import { useColors } from "../colors";
import { Ring } from "./ring";
import { clock } from "./words";

/** Vibrate only when the rest ends on screen, not when the app comes back long after. */
const JUST_NOW_MS = 3_000;

/** The set after the rest, in words. */
export type UpNext = { exercise: string; set: string; reading: string };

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
  const now = useNow(rest.endsAt);
  const left = restSecondsLeft(rest.endsAt, now);

  const over = left === 0;
  useEffect(() => {
    // The notification vibrates by itself when it is allowed.
    if (over && alerts === "off" && Date.now() - rest.endsAt < JUST_NOW_MS) {
      Vibration.vibrate([0, 300, 150, 300]);
    }
  }, [over, alerts, rest.endsAt]);

  if (over) return <RestOver active={rest.active} upNext={upNext} onDone={onDone} />;
  return (
    <View className="gap-3 rounded-2xl border-2 border-energy/50 bg-surface p-3">
      <View className="gap-3 md:flex-row md:items-center">
        <View className="flex-row items-center gap-3 md:flex-1">
          <Ring share={left / rest.seconds} size={56}>
            <RingIcon />
          </Ring>
          <View className="flex-1">
            <Text numberOfLines={1} className="text-sm font-semibold text-energy-ink">
              {t(rest.active ? "restActive" : "restRecovering")}
            </Text>
            <Text className="text-4xl font-bold text-foreground">{clock(left)}</Text>
          </View>
          <View className="w-28 flex-row">
            <Button
              variant="outline"
              label={t("restExtend", { seconds: REST_EXTEND_SECONDS })}
              onPress={onExtend}
            />
          </View>
        </View>
        <View className="flex-row items-center gap-3 md:flex-1">
          <Text numberOfLines={2} className="flex-1 text-sm text-muted-foreground">
            {upNext
              ? t("upNext", {
                  summary: `${upNext.exercise}, ${t("setSummary", { name: upNext.set, prescription: upNext.reading })}`,
                })
              : t("allSetsDone")}
          </Text>
          <View className="w-28 flex-row">
            <Button
              label={t("restSkip")}
              accessibilityLabel={t("restSkipLabel")}
              onPress={onDone}
            />
          </View>
        </View>
      </View>
      {(alerts === "late" || alerts === "off") && <AlertHelp alerts={alerts} />}
    </View>
  );
}

function RingIcon() {
  const colors = useColors();
  return <Zap size={20} color={colors["energy-ink"]} />;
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
  const colors = useColors();
  return (
    <Modal statusBarTranslucent navigationBarTranslucent onRequestClose={onDone}>
      <ScrollView
        className="flex-1 bg-energy"
        contentContainerClassName="grow"
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <Pressable
          accessibilityRole="button"
          onPress={onDone}
          className="grow items-center justify-center gap-6 p-6"
        >
          <View className="size-16 items-center justify-center rounded-full bg-energy-foreground/15">
            <Zap size={32} color={colors["energy-foreground"]} />
          </View>
          <Text className="text-base font-bold text-energy-foreground">
            {t(active ? "restOverKickerActive" : "restOverKicker")}
          </Text>
          <Text className="text-center text-4xl font-extrabold text-energy-foreground">
            {upNext ? upNext.exercise : t("allSetsDone")}
          </Text>
          {upNext && (
            <View className="w-full max-w-sm items-center gap-1 rounded-3xl border border-energy-foreground/20 bg-energy-foreground/10 px-6 py-4">
              <Text className="text-base font-semibold text-energy-foreground">{upNext.set}</Text>
              <Text className="text-center text-3xl font-extrabold text-energy-foreground">
                {upNext.reading}
              </Text>
            </View>
          )}
          <Text className="text-base font-semibold text-energy-foreground">{t("restOverTap")}</Text>
        </Pressable>
      </ScrollView>
    </Modal>
  );
}
