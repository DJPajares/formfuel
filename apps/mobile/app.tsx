import { StatusBar } from "expo-status-bar";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { AppState, ScrollView, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { IntlProvider, useTranslations } from "use-intl";
import { Button } from "./button";
import {
  type AlertMode,
  clearAll,
  listRests,
  listSets,
  type LoggedSet,
  logSet,
  type Rest,
  runningRest,
} from "./lib/db";
import {
  allowAlerts,
  askForExactAlerts,
  collectAlertTimes,
  exactAlertsAllowed,
  onAlert,
  skipRest,
  startRest,
} from "./lib/rest-alert";
import messages from "./messages/en.json";

// The native trial (ADR 0004, "To prove first"): offline sets, and how late the rest alert is on a
// locked phone. Real screens replace it.

const RESTS = [15, 60, 120];

export function App() {
  return (
    <IntlProvider locale="en" messages={messages}>
      <SafeAreaProvider>
        <StatusBar />
        <Trial />
      </SafeAreaProvider>
    </IntlProvider>
  );
}

function Trial() {
  const t = useTranslations("Trial");
  const insets = useSafeAreaInsets();
  const [sets, setSets] = useState<LoggedSet[]>(listSets);
  const [rests, setRests] = useState<Rest[]>(listRests);
  const [running, setRunning] = useState<Rest | null>(runningRest);
  const [exact, setExact] = useState(false);
  const [alarm, setAlarm] = useState(false);
  const [problem, setProblem] = useState<"blocked" | "failed" | null>(null);

  const reload = useCallback(() => {
    setSets(listSets());
    setRests(listRests());
    setRunning(runningRest());
  }, []);
  const refresh = useCallback(
    () =>
      Promise.all([exactAlertsAllowed(), collectAlertTimes()]).then(([allowed]) => {
        setExact(allowed);
        reload();
      }),
    [reload],
  );

  useEffect(() => {
    void refresh();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const stop = onAlert(reload);
    return () => {
      appState.remove();
      stop();
    };
  }, [refresh, reload]);

  const mode: AlertMode = !exact ? "rough" : alarm ? "alarm" : "exact";

  async function start(seconds: number) {
    try {
      if (!(await allowAlerts(t("channel")))) return setProblem("blocked");
      if (running) await skipRest(running.id);
      await startRest(seconds, mode, { title: t("alertTitle"), body: t("alertBody") });
      setProblem(null);
    } catch {
      setProblem("failed");
    }
    reload();
  }

  async function clear() {
    if (running) await skipRest(running.id);
    clearAll();
    reload();
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 }}
      contentContainerClassName="gap-4 px-4"
    >
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-2xl font-bold text-foreground">
          {t("title")}
        </Text>
        <Text className="text-sm text-muted-foreground">{t("intro")}</Text>
      </View>

      <Section title={t("setsTitle")} body={t("setsBody")}>
        <Text className="text-xl font-semibold text-foreground">
          {t("setsCount", { count: sets.length })}
        </Text>
        {sets.slice(0, 3).map((set) => (
          <Text key={set.id} className="text-sm text-muted-foreground">
            {t("setLine", { reps: set.reps, load: set.loadKg })}
          </Text>
        ))}
        <View className="flex-row">
          <Button
            label={t("logSet")}
            onPress={() => {
              logSet(8, 50);
              reload();
            }}
          />
        </View>
      </Section>

      <Section title={t("restTitle")} body={t("restBody")}>
        <Text className="text-sm font-medium text-foreground">{t("modeLabel", { mode })}</Text>
        {exact ? (
          <View className="flex-row">
            <Button
              variant="secondary"
              label={alarm ? t("useExact") : t("useAlarm")}
              onPress={() => setAlarm(!alarm)}
            />
          </View>
        ) : (
          <>
            <Text className="text-sm text-muted-foreground">{t("modeRough")}</Text>
            <View className="flex-row">
              <Button
                variant="secondary"
                label={t("allowExact")}
                onPress={() => void askForExactAlerts().then(refresh)}
              />
            </View>
          </>
        )}
        <View className="flex-row gap-2">
          {RESTS.map((seconds) => (
            <Button
              key={seconds}
              label={t("restStart", { seconds })}
              accessibilityLabel={t("restStartLabel", { seconds })}
              onPress={() => void start(seconds)}
            />
          ))}
        </View>
        {running && (
          <Countdown
            key={running.id}
            endsAt={running.endsAt}
            onEnd={refresh}
            onSkip={() => void skipRest(running.id).then(refresh)}
          />
        )}
        {problem && (
          <Text accessibilityRole="alert" className="text-sm text-danger">
            {t(problem)}
          </Text>
        )}
      </Section>

      <Section title={t("resultsTitle")}>
        {rests.length === 0 && (
          <Text className="text-sm text-muted-foreground">{t("resultsEmpty")}</Text>
        )}
        {rests
          .filter((rest) => rest.id !== running?.id)
          .map((rest) => (
            <View key={rest.id} className="flex-row justify-between gap-4">
              <Text className="text-base text-muted-foreground">
                {t("resultRest", { seconds: rest.seconds, mode: rest.mode })}
              </Text>
              <Text className="text-base font-semibold text-foreground">
                {rest.alertedAt === null
                  ? t("resultMissing")
                  : t("resultLate", {
                      seconds: ((rest.alertedAt - rest.endsAt) / 1000).toFixed(1),
                    })}
              </Text>
            </View>
          ))}
        <View className="flex-row">
          <Button variant="secondary" label={t("clear")} onPress={() => void clear()} />
        </View>
      </Section>
    </ScrollView>
  );
}

function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <Text accessibilityRole="header" className="text-lg font-semibold text-card-foreground">
        {title}
      </Text>
      {body && <Text className="text-sm text-muted-foreground">{body}</Text>}
      {children}
    </View>
  );
}

/** Counts down to a stored end time, so it stays right after the phone was locked. */
function Countdown({
  endsAt,
  onEnd,
  onSkip,
}: {
  endsAt: number;
  onEnd: () => void;
  onSkip: () => void;
}) {
  const t = useTranslations("Trial");
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));

  useEffect(() => {
    const timer = setInterval(() => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) {
        clearInterval(timer);
        onEnd();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt, onEnd]);

  return (
    <View className="flex-row items-center gap-4">
      <Text className="flex-1 text-xl font-semibold text-energy-ink">
        {t("restLeft", { seconds: left })}
      </Text>
      <Button variant="secondary" label={t("skip")} onPress={onSkip} />
    </View>
  );
}
