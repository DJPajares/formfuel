import { type PlanOverview, toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { router } from "expo-router";
import { createContext, type ReactNode, use, useEffect, useRef, useState } from "react";
import { api, as } from "./api";
import { type Inbox, useInboxAnswer } from "./inbox";
import { pullWorkout, useOpenWorkout } from "./live";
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
  setView: (view: View) => void;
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
  function setView(next: View) {
    writeSaved("view", account.id, next);
    setChosen(next);
  }
  const inbox = useInboxAnswer(account.id);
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
      value={{ account, me, overview, view, canSwitch: isCoach && trains, setView, inbox }}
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
export function useOpenView(): (view: View, tab?: "/plans") => void {
  const { view, setView } = useAccount();
  // The other view's tabs exist only once the switch has rendered.
  const asked = useRef<{ tab?: "/plans" | undefined } | null>(null);
  const [, render] = useState({});
  useEffect(() => {
    if (!asked.current) return;
    const { tab } = asked.current;
    asked.current = null;
    router.dismissTo(view === "coach" ? (tab ?? "/clients") : "/");
  });
  return (next, tab) => {
    asked.current = { tab };
    setView(next);
    // Also when that view shows already.
    render({});
  };
}

/** The person plans their own training (solo mode, PRD §19). */
export const isSolo = (me: Me) => me.selfCoached && me.trainingWith === me.id;
