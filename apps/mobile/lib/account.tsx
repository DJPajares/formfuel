import { type PlanOverview, toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { router } from "expo-router";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { api, as } from "./api";
import { type Inbox, useInboxAnswer } from "./inbox";
import { pullWorkout, useOpenWorkout } from "./live";
import { forgetPush, keepPush, onPush } from "./push";
import { onReconnect } from "./reconnect";
import { cancelRestAlert } from "./rest-alert";
import { readSaved, writeSaved } from "./saved";
import { startSync } from "./sync";
import type { Account } from "./supabase";
import { type Answer, useAnswer } from "./use-answer";
import { saveWorkoutDays } from "./workout-days";

const loadMe = async (session: Session) => {
  const res = await api.me.$get({}, as(session));
  if (!res.ok) throw new Error("me_failed");
  return res.json();
};

const loadOverview = async (session: Session): Promise<PlanOverview | null> => {
  const res = await api.clients[":clientId"].assignment.$get(
    { param: { clientId: session.user.id }, query: { date: toLocalDateString() } },
    as(session),
  );
  if (!res.ok) throw new Error("overview_failed");
  const { assignment } = await res.json();
  void saveWorkoutDays(session, assignment);
  return assignment;
};

export type Me = Awaited<ReturnType<typeof loadMe>>;

export type View = "client" | "coach";

type SignedIn = {
  account: Account;
  me: Answer<Me>;
  overview: Answer<PlanOverview | null>;
  /** Which screens show: their own training, or their clients (PRD §4.4). */
  view: View;
  /** They have both views and can switch. */
  canSwitch: boolean;
  openView: (view: View, tab?: "/plans") => void;
  inbox: Inbox;
};

const AccountContext = createContext<SignedIn | null>(null);

/** Everything the signed-in screens share. Mount it with the account's id as `key`. */
export function AccountProvider({ account, children }: { account: Account; children: ReactNode }) {
  const me = useAnswer("me", account.id, loadMe);
  const overview = useAnswer("overview", account.id, loadOverview, { withWorkouts: true });
  const [chosen, setChosen] = useState(() => readSaved<View>("view", account.id));
  // A workout in progress can still be finished after their coach ended coaching.
  const training = useOpenWorkout(account.id) !== null;
  const isCoach = me.data?.isCoach ?? false;
  const trains = !me.data || me.data.hasActiveCoach || isSolo(me.data) || training;
  const view = isCoach && (chosen === "coach" || !trains) ? "coach" : "client";
  // The other view's tabs exist only once the switch has rendered. Kept here, because the screen
  // that asked may be gone by then.
  const [asked, setAsked] = useState<{ path: "/" | "/clients" | "/plans" } | null>(null);
  useEffect(() => {
    if (asked) router.dismissTo(asked.path);
  }, [asked]);
  function openView(next: View, tab?: "/plans") {
    writeSaved("view", account.id, next);
    setChosen(next);
    setAsked({ path: next === "coach" ? (tab ?? "/clients") : "/" });
  }
  const inbox = useInboxAnswer(account.id);
  const { refresh: refreshInbox } = inbox;
  useEffect(() => onPush(() => void refreshInbox()), [refreshInbox]);
  useEffect(() => {
    let kept: Promise<boolean> | null = null;
    const keep = () => {
      kept ??= keepPush(account.id).then((done) => {
        if (!done) kept = null;
        return done;
      });
    };
    keep();
    const stop = onReconnect(keep);
    return () => {
      stop();
      forgetPush();
    };
  }, [account.id]);
  useEffect(() => startSync(account.id), [account.id]);
  // A workout in progress may have started, or moved on, on another device.
  useEffect(() => {
    void pullWorkout(account.id);
    return onReconnect(() => void pullWorkout(account.id));
  }, [account.id]);
  // Signed out: a rest alert would name the last person's workout.
  useEffect(() => cancelRestAlert, []);
  return (
    <AccountContext
      value={{ account, me, overview, view, canSwitch: isCoach && trains, openView, inbox }}
    >
      {children}
    </AccountContext>
  );
}

export function useAccount(): SignedIn {
  const signedIn = use(AccountContext);
  if (!signedIn) throw new Error("useAccount needs a signed-in screen");
  return signedIn;
}

/** Opens a view's first tab, or its plans, switching to that view when the person has it. */
export const useOpenView = () => useAccount().openView;

/** The person plans their own training (solo mode, PRD §19). */
export const isSolo = (me: Me) => me.selfCoached && me.trainingWith === me.id;
