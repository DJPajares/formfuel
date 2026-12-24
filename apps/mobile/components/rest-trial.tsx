import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "./button";
import { type AlertMode, clearRests, listRests, type Rest, runningRest } from "../lib/db";
import {
  allowAlerts,
  askForExactAlerts,
  cancelAlerts,
  collectAlertTimes,
  exactAlertsAllowed,
  onAlert,
  pendingAlerts,
  skipRest,
  startRest,
} from "../lib/rest-alert";
import { Section } from "./section";

const RESTS = [15, 60, 120];

/** The rest alert trial: how late the alert is on a locked phone. */
export function RestTrial() {
  const t = useTranslations("Trial");
  const [rests, setRests] = useState<Rest[]>(listRests);
  const [running, setRunning] = useState<Rest | null>(runningRest);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [exact, setExact] = useState(false);
  const [alarm, setAlarm] = useState(false);
  const [problem, setProblem] = useState<"blocked" | "failed" | null>(null);
  const busy = useRef(false);

  const reload = useCallback(() => {
    setRests(listRests());
    setRunning(runningRest());
  }, []);
  const refresh = useCallback(
    () =>
      Promise.all([exactAlertsAllowed(), pendingAlerts(), collectAlertTimes()])
        .then(([allowed, ids]) => {
          setExact(allowed);
          setPending(ids);
        })
        .catch(() => setProblem("failed"))
        .finally(reload),
    [reload],
  );

  useEffect(() => {
    void refresh();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    const stop = onAlert(() => void refresh());
    return () => {
      appState.remove();
      stop();
    };
  }, [refresh]);

  const modeFor = (allowed: boolean): AlertMode => (!allowed ? "rough" : alarm ? "alarm" : "exact");

  /** One action at a time: a second tap would start a rest beside the first one. */
  async function run(action: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setProblem(null);
    try {
      await action();
    } catch {
      setProblem("failed");
    }
    await refresh();
    busy.current = false;
  }

  const start = (seconds: number) =>
    run(async () => {
      if (!(await allowAlerts(t("channel")))) return setProblem("blocked");
      // Read both now: what's on screen can be older than the phone's own state.
      const current = runningRest();
      if (current) await skipRest(current.id);
      const mode = modeFor(await exactAlertsAllowed());
      await startRest(seconds, mode, { title: t("alertTitle"), body: t("alertBody") });
    });

  const clear = () =>
    run(async () => {
      await cancelAlerts();
      clearRests();
    });

  return (
    <>
      <Section title={t("restTitle")} body={t("restBody")}>
        <Text className="text-sm font-medium text-foreground">
          {t("modeLabel", { mode: modeFor(exact) })}
        </Text>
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
                onPress={() => void run(askForExactAlerts)}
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
            onSkip={() => void run(() => skipRest(running.id))}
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
                  ? t(pending.has(rest.id) ? "resultWaiting" : "resultMissing")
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
    </>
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
