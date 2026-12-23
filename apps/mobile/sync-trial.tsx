import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button } from "./button";
import { outbox } from "./lib/db";
import { type Account, onAccountChange, savedAccount, signOut } from "./lib/supabase";
import { startSync, syncNow } from "./lib/sync";
import {
  currentWorkout,
  finishTestWorkout,
  loadExercise,
  logTestSet,
  MAX_SETS,
  removeTestWorkout,
  setsOnAccount,
} from "./lib/test-workout";
import { Section } from "./section";
import { SignInForm } from "./sign-in-form";

/** Sign-in, then sets logged offline that must reach the account exactly once. */
export function SyncTrial() {
  const [account, setAccount] = useState(savedAccount);
  useEffect(() => onAccountChange(setAccount), []);

  if (!account) return <SignInForm />;
  return <SyncCard key={account.id} account={account} />;
}

const read = (clientId: string) => {
  const workout = currentWorkout(clientId);
  return {
    sets: workout?.sets.length ?? 0,
    finished: workout !== null && workout.session.completedAt !== null,
    exists: workout !== null,
    waiting: outbox.pendingCount(clientId),
    refused: outbox.refusedCount(clientId),
  };
};

type Message = { text: string; problem?: boolean };

function SyncCard({ account }: { account: Account }) {
  const t = useTranslations("Sync");
  const clientId = account.id;
  const [state, setState] = useState(() => read(clientId));
  const [message, setMessage] = useState<Message | null>(null);
  const [working, setWorking] = useState(false);
  const busy = useRef(false);

  const reload = useCallback(() => setState(read(clientId)), [clientId]);
  useEffect(
    () =>
      startSync(clientId, () => {
        reload();
        // Kept on the phone while there is a signal, so the first set can be logged offline.
        void loadExercise().catch(() => null);
      }),
    [clientId, reload],
  );

  /** One action at a time, and what it did or why it couldn't. */
  async function run(action: () => Promise<Message | null>) {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setMessage(null);
    const result = await action().catch(() => ({ text: t("failed"), problem: true }));
    setMessage(result);
    reload();
    setWorking(false);
    busy.current = false;
  }

  const logSet = () =>
    run(async () => {
      const exerciseId = await loadExercise().catch(() => null);
      if (!exerciseId) return { text: t("noExercise"), problem: true };
      logTestSet(clientId, exerciseId, t("workoutTitle"));
      void syncNow(clientId);
      return null;
    });

  /** Sends what is waiting, then compares the account's copy with this phone's. */
  const compare = async (): Promise<Message> => {
    const workout = currentWorkout(clientId);
    const offline = { text: t("offline"), problem: true };
    if (!workout || !(await syncNow(clientId))) return offline;
    const onAccount = await setsOnAccount(clientId, workout.session.id).catch(() => null);
    if (onAccount === null) return offline;
    const phone = workout.sets.length;
    return onAccount === phone
      ? { text: t("match", { count: onAccount }) }
      : { text: t("mismatch", { account: onAccount, phone }), problem: true };
  };

  const check = () =>
    run(() => {
      finishTestWorkout(clientId);
      return compare();
    });

  const sendAgain = () =>
    run(() => {
      outbox.queueAgain(clientId);
      return compare();
    });

  const remove = () =>
    run(async () => {
      removeTestWorkout(clientId);
      if (!(await syncNow(clientId))) return { text: t("removeWaiting") };
      return outbox.refusedCount(clientId) > 0 ? null : { text: t("removed") };
    });

  return (
    <Section title={t("title")} body={t("body")}>
      <Text className="text-xl font-semibold text-foreground">
        {t("count", { count: state.sets })}
      </Text>
      {(state.exists || state.waiting > 0) && (
        <Text className="text-sm text-muted-foreground">
          {state.waiting > 0 ? t("waiting", { count: state.waiting }) : t("synced")}
        </Text>
      )}
      {state.refused > 0 && (
        <Text className="text-sm text-danger">{t("refused", { count: state.refused })}</Text>
      )}
      {!state.finished && state.sets < MAX_SETS && (
        <View className="flex-row">
          <Button label={t("logSet")} disabled={working} onPress={() => void logSet()} />
        </View>
      )}
      {state.exists && (
        <>
          {!state.finished && <Text className="text-sm text-muted-foreground">{t("warning")}</Text>}
          <View className="flex-row gap-2">
            <Button
              variant="secondary"
              label={t("check")}
              disabled={working}
              onPress={() => void check()}
            />
            {state.finished && (
              <Button
                variant="secondary"
                label={t("sendAgain")}
                disabled={working}
                onPress={() => void sendAgain()}
              />
            )}
          </View>
          <View className="flex-row">
            <Button
              variant="secondary"
              label={t("remove")}
              disabled={working}
              onPress={() => void remove()}
            />
          </View>
        </>
      )}
      {(working || message) && (
        <Text
          accessibilityLiveRegion="polite"
          className={`text-sm font-medium ${message?.problem ? "text-danger" : "text-foreground"}`}
        >
          {working ? t("working") : message?.text}
        </Text>
      )}
      <Text className="text-sm text-muted-foreground">
        {t("signedIn", { email: account.email })}
      </Text>
      <View className="flex-row">
        <Button
          variant="secondary"
          label={t("signOut")}
          disabled={working}
          // The test workout stays on the phone, so it can still be removed after signing in.
          onPress={() => void run(() => signOut().then(() => null))}
        />
      </View>
    </Section>
  );
}
