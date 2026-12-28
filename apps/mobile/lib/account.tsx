import { type PlanOverview, toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { router } from "expo-router";
import { createContext, type ReactNode, use, useEffect, useState } from "react";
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
  /** They neither coach nor train with a plan yet, so there is no view to show. */
  newHere: boolean;
  openView: (view: View, at?: "/plans" | "own") => void;
  /** Switches from a tab to the other view, at the tab they left there. */
  switchView: (view: View, from: string) => void;
  inbox: Inbox;
};

/** The tabs of each view that are worth coming back to. The first is its home. */
const TABS = {
  client: ["/", "/plan", "/nutrition"],
  coach: ["/clients", "/plans", "/exercises"],
} as const;
type Tab = (typeof TABS)[View][number];

const AccountContext = createContext<SignedIn | null>(null);

/** Everything the signed-in screens share. Mount it with the account's id as `key`. */
export function AccountProvider({ account, children }: { account: Account; children: ReactNode }) {
  const me = useAnswer("me", account.id, loadMe);
  const answer = useAnswer("overview", account.id, loadOverview, { withWorkouts: true });
  // A copy without a calendar is from when plans could be in rotation: it can't be shown.
  const overview = answer.data && !answer.data.calendar ? { ...answer, data: undefined } : answer;
  const [chosen, setChosen] = useState(() => readSaved<View>("view", account.id));
  // A workout in progress can still be finished after their coach ended coaching.
  const training = useOpenWorkout(account.id) !== null;
  const isCoach = me.data?.isCoach ?? false;
  const trains = !me.data || me.data.hasActiveCoach || isSolo(me.data) || training;
  const view = isCoach && (chosen === "coach" || !trains) ? "coach" : "client";
  // The other view's tabs exist only once the switch has rendered. Kept here, because the screen
  // that asked may be gone by then.
  const [asked, setAsked] = useState<{ path: Tab; own: boolean } | null>(null);
  const [left, setLeft] = useState<{ [V in View]?: Tab }>({});
  useEffect(() => {
    if (!asked) return;
    router.dismissTo(asked.path);
    if (asked.own) {
      router.push({ pathname: "/clients/[clientId]", params: { clientId: account.id } });
    }
  }, [asked, account.id]);
  function open(next: View, path: Tab, own = false) {
    writeSaved("view", account.id, next);
    setChosen(next);
    setAsked({ path, own });
  }
  function openView(next: View, at?: "/plans" | "own") {
    open(next, next === "coach" && at === "/plans" ? at : TABS[next][0], at === "own");
  }
  function switchView(next: View, from: string) {
    const tab = TABS[view].find((path) => path === from);
    if (tab) setLeft({ ...left, [view]: tab });
    open(next, left[next] ?? TABS[next][0]);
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
      value={{
        account,
        me,
        overview,
        view,
        canSwitch: isCoach && trains,
        newHere: !isCoach && !trains,
        openView,
        switchView,
        inbox,
      }}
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

/** Opens a view's first tab, its plans, or their own page among the clients, switching to that view when the person has it. */
export const useOpenView = () => useAccount().openView;

/** The person plans their own training (solo mode, PRD §19). */
export const isSolo = (me: Me) => me.selfCoached && me.trainingWith === me.id;
