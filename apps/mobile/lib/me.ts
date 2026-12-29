import { toLocalDateString } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { type Me, useAccount } from "./account";
import { api, as } from "./api";
import { forgetPerson } from "./db";
import { clearSaved } from "./saved";
import { currentSession, holdCalls } from "./supabase";
import { syncSettled } from "./sync";
import { useAnswer } from "./use-answer";

// The signed-in person's own account: their name, units and solo mode, their counts, and deleting it.

type MeChange = Partial<Pick<Me, "displayName" | "unitPreference" | "selfCoached">>;

/** Changes the account, which needs a connection. The function says whether it was saved. */
export function useChangeMe(): (change: MeChange) => Promise<boolean> {
  const { account, me, overview } = useAccount();
  return async (change) => {
    try {
      const session = await currentSession();
      if (session?.user.id !== account.id) return false;
      const res = await api.me.$patch({ json: change }, as(session));
      if (!res.ok) return false;
      await me.renew();
      if (change.displayName !== undefined) void overview.refresh();
      return true;
    } catch {
      return false;
    }
  };
}

const loadStats = async (session: Session) => {
  const res = await api.me.stats.$get({ query: { date: toLocalDateString() } }, as(session));
  if (!res.ok) throw new Error("stats_failed");
  return res.json();
};

/** The person's own counts for their profile, undefined until known. */
export function useMyStats() {
  const { data, refresh } = useAnswer(null, useAccount().account.id, loadStats);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  return data;
}

/**
 * Deletes the person's account (PRD §20.3) and what this phone kept for them. Follow "deleted" with
 * `signOutEverywhere`.
 *
 * "refused": nothing changed. "unknown": no clear answer, so it may be gone. Except when refused,
 * calls to the API stay held back until `holdCalls(false)`.
 */
export async function deleteAccount(accountId: string): Promise<"deleted" | "refused" | "unknown"> {
  // Asked again after an unclear answer, calls are still held back.
  holdCalls(false);
  const session = await currentSession();
  if (session?.user.id !== accountId) return "refused";
  holdCalls(true);
  await syncSettled();
  // Safe to repeat, so one lost answer gets a second try.
  for (let tries = 0; tries < 2; tries += 1) {
    try {
      const res = await api.me.$delete({}, as(session));
      if (res.ok) {
        forgetPerson(accountId);
        clearSaved(accountId);
        return "deleted";
      }
      // Only a first answer proves nothing happened; after a lost one, it may have.
      if ((res.status as number) < 500 && tries === 0) {
        holdCalls(false);
        return "refused";
      }
    } catch {
      // No answer: it may or may not have happened.
    }
  }
  return "unknown";
}
