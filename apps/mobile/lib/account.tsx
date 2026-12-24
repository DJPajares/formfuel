import { type PlanOverview, toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { createContext, type ReactNode, use, useEffect } from "react";
import { api, as } from "./api";
import { onSyncTried, startSync } from "./sync";
import type { Account } from "./supabase";
import { type Answer, useAnswer } from "./use-answer";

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
  return (await res.json()).assignment;
};

export type Me = Awaited<ReturnType<typeof loadMe>>;

type SignedIn = { account: Account; me: Answer<Me>; overview: Answer<PlanOverview | null> };

const AccountContext = createContext<SignedIn | null>(null);

/** Everything the signed-in screens share. Mount it with the account's id as `key`. */
export function AccountProvider({ account, children }: { account: Account; children: ReactNode }) {
  const me = useAnswer("me", account.id, loadMe);
  const overview = useAnswer("overview", account.id, loadOverview);
  useEffect(() => startSync(account.id), [account.id]);
  // Next up and the week come from the server, so ask again once it has new workouts.
  const { refresh } = overview;
  useEffect(() => onSyncTried((delivered) => void (delivered && refresh())), [refresh]);
  return <AccountContext value={{ account, me, overview }}>{children}</AccountContext>;
}

export function useAccount(): SignedIn {
  const signedIn = use(AccountContext);
  if (!signedIn) throw new Error("useAccount needs a signed-in screen");
  return signedIn;
}

/** The person plans their own training (solo mode, PRD §19). */
export const isSolo = (me: Me) => me.selfCoached && me.trainingWith === me.id;
