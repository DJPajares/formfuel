import {
  addDays,
  type FoodInput,
  type NutritionLevel,
  type NutritionMacros,
  sumMacros,
} from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// A client's targets, tracking level and meal picks, as their coach sets them (PRD §12). It needs a
// connection and nothing is kept on the phone.

/** Null when they aren't this coach's client anymore. */
const loadNutrition = async (session: Session, clientId: string, date: string) => {
  const res = await api.clients[":clientId"].nutrition.targets.$get(
    { param: { clientId }, query: { date } },
    as(session),
  );
  if (res.status === 403) return null;
  if (!res.ok) throw new Error("nutrition_failed");
  return res.json();
};
export type ClientNutrition = NonNullable<Awaited<ReturnType<typeof loadNutrition>>>;
export type MealPick = ClientNutrition["picks"][number];

export function useClientNutrition(clientId: string, date: string) {
  const { account } = useAccount();
  const load = useCallback(
    (session: Session) => loadNutrition(session, clientId, date),
    [clientId, date],
  );
  return useAnswer(null, account.id, load);
}

/** The 7 days up to today, newest first: calories logged, or the day's check-in. */
const loadFoodWeek = async (session: Session, clientId: string, to: string) => {
  const dates = Array.from({ length: 7 }, (_, i) => addDays(to, -i));
  const request = { param: { clientId }, query: { from: addDays(to, -6), to } };
  const [entriesRes, checkInsRes] = await Promise.all([
    api.clients[":clientId"].nutrition.entries.$get(request, as(session)),
    api.clients[":clientId"].nutrition["check-ins"].$get(request, as(session)),
  ]);
  if (!entriesRes.ok || !checkInsRes.ok) throw new Error("food_week_failed");
  const { entries } = await entriesRes.json();
  const { checkIns } = await checkInsRes.json();
  return dates.map((localDate) => {
    const day = entries.filter((entry) => entry.localDate === localDate);
    return {
      localDate,
      kcal: day.length > 0 ? sumMacros(day).kcal : null,
      checkIn: checkIns.find((row) => row.localDate === localDate) ?? null,
    };
  });
};
export type FoodDay = Awaited<ReturnType<typeof loadFoodWeek>>[number];

export function useFoodWeek(clientId: string, to: string) {
  const { account } = useAccount();
  const load = useCallback(
    (session: Session) => loadFoodWeek(session, clientId, to),
    [clientId, to],
  );
  return useAnswer(null, account.id, load);
}

const sessionOf = async (accountId: string) => {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  return session;
};

/** Saves the targets from a day on. A day type left out keeps what it had. Null: not saved. */
export async function saveTargets(
  accountId: string,
  clientId: string,
  effectiveFrom: string,
  targets: { training?: NutritionMacros; rest?: NutritionMacros },
) {
  try {
    const res = await api.clients[":clientId"].nutrition.targets.$put(
      { param: { clientId }, json: { effectiveFrom, ...targets } },
      as(await sessionOf(accountId)),
    );
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function saveLevel(accountId: string, clientId: string, level: NutritionLevel) {
  try {
    const res = await api.clients[":clientId"].nutrition.level.$put(
      { param: { clientId }, json: { level } },
      as(await sessionOf(accountId)),
    );
    return res.ok;
  } catch {
    return false;
  }
}

/** Adds a meal the client sees as a one-tap add. "full": they have as many as one coach may keep. */
export async function addPick(
  accountId: string,
  clientId: string,
  { name, ...macros }: FoodInput & { name: string },
): Promise<MealPick | "full" | "failed"> {
  try {
    const res = await api.clients[":clientId"].nutrition.picks.$post(
      { param: { clientId }, json: { name, ...macros } },
      as(await sessionOf(accountId)),
    );
    if (res.status === 409) return "full";
    return res.ok ? ((await res.json()) as MealPick) : "failed";
  } catch {
    return "failed";
  }
}

export async function removePick(accountId: string, clientId: string, pickId: string) {
  try {
    const res = await api.clients[":clientId"].nutrition.picks[":pickId"].$delete(
      { param: { clientId, pickId } },
      as(await sessionOf(accountId)),
    );
    // 404: already removed, such as on another device.
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}
