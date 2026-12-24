import {
  DEFAULT_NUTRITION_LEVEL,
  type DayType,
  type FavoriteMealRecord,
  type FoodEntryRecord,
  type FoodInput,
  previousLocalDate,
  type QuickAdd,
  quickAddsFor,
  resolveDayType,
  scheduledOn,
  toLocalDateString,
} from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useFocusEffect } from "expo-router";
import * as Network from "expo-network";
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import { meals, workouts } from "./db";
import { onReconnect } from "./reconnect";
import { readSaved, writeSaved } from "./saved";
import { askServer, changed, save, useStored } from "./stored";
import { onSyncTried } from "./sync";
import { useAnswer } from "./use-answer";
import { useHour } from "./use-today";

// Food logging (PRD §12): each tap saves on the phone, updates the screen, and syncs in the
// background.

export const useEntries = (clientId: string, localDate: string) =>
  useStored(`entries:${clientId}:${localDate}`, () => meals.entriesOn(clientId, localDate));
export const useFavorites = (clientId: string) =>
  useStored(`favorites:${clientId}`, () => meals.favorites(clientId));
export const useCheckIn = (clientId: string, localDate: string) =>
  useStored(`checkIn:${clientId}:${localDate}`, () => meals.checkInOn(clientId, localDate));

export function addFood(clientId: string, localDate: string, input: FoodInput): FoodEntryRecord {
  const entry = meals.add(clientId, localDate, input);
  save(clientId);
  return entry;
}

export function logFavorite(
  clientId: string,
  favorite: FavoriteMealRecord,
  localDate: string,
): FoodEntryRecord {
  const entry = meals.logFavorite(clientId, favorite, localDate);
  save(clientId);
  return entry;
}

export function changeFood(...change: Parameters<typeof meals.change>): void {
  meals.change(...change);
  save(change[0]);
}

export function copyFood(...copy: Parameters<typeof meals.copy>): void {
  meals.copy(...copy);
  save(copy[0]);
}

export function saveFavorite(...favorite: Parameters<typeof meals.saveFavorite>): void {
  meals.saveFavorite(...favorite);
  save(favorite[0]);
}

export function removeRecord(...record: Parameters<typeof meals.remove>): void {
  meals.remove(...record);
  save(record[0]);
}

export function restoreRecord(...record: Parameters<typeof meals.restore>): void {
  meals.restore(...record);
  save(record[0]);
}

export function answerCheckIn(...answer: Parameters<typeof meals.checkIn>): void {
  meals.checkIn(...answer);
  save(answer[0]);
}

/**
 * Brings today's and yesterday's food, the favorites and the check-ins up to date. False when the
 * server didn't answer.
 */
async function refreshFood(clientId: string, today: string): Promise<boolean> {
  const dates = [previousLocalDate(today), today];
  const query = { from: dates[0]!, to: today };
  const answer = await askServer(clientId, async (session) => {
    const nutrition = api.clients[":clientId"].nutrition;
    const param = { clientId };
    const [entries, favorites, checkIns] = await Promise.all([
      nutrition.entries.$get({ param, query }, as(session)),
      nutrition.favorites.$get({ param }, as(session)),
      nutrition["check-ins"].$get({ param, query }, as(session)),
    ]);
    if (!entries.ok || !favorites.ok || !checkIns.ok) return null;
    return {
      ...(await entries.json()),
      ...(await favorites.json()),
      ...(await checkIns.json()),
    };
  });
  if (!answer) return false;
  const inDates = (record: { localDate: string }) => dates.includes(record.localDate);
  meals.replace(clientId, "foodEntry", answer.entries, inDates);
  meals.replace(clientId, "favoriteMeal", answer.favorites);
  meals.replace(clientId, "nutritionCheckIn", answer.checkIns, inDates);
  changed();
  return true;
}

/**
 * Keeps the day's food up to date while its screen shows. `checked` is the date the server last
 * answered for, or that was opened offline: until then, today may hold entries this phone hasn't
 * seen.
 */
export function useFreshFood(clientId: string, today: string) {
  const [checked, setChecked] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    const answered = await refreshFood(clientId, today).catch(() => false);
    if (answered || (await isOffline())) setChecked(today);
  }, [clientId, today]);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return onReconnect(() => void refresh());
    }, [refresh]),
  );
  return { checked: checked === today, refresh };
}

const loadTargets = async (session: Session) => {
  const res = await api.clients[":clientId"].nutrition.targets.$get(
    { param: { clientId: session.user.id }, query: { date: toLocalDateString() } },
    as(session),
  );
  if (!res.ok) throw new Error("targets_failed");
  return res.json();
};

const loadRecent = async (session: Session) => {
  const res = await api.clients[":clientId"].nutrition.recent.$get(
    { param: { clientId: session.user.id }, query: { to: toLocalDateString() } },
    as(session),
  );
  if (!res.ok) throw new Error("recent_failed");
  return (await res.json()).entries;
};

const isOffline = () =>
  Network.getNetworkStateAsync().then(
    ({ isInternetReachable }) => isInternetReachable === false,
    () => false,
  );

type Chosen = { localDate: string; dayType: DayType };

/** Today's day type and target (PRD §12.1), and how much detail the coach asks for. */
export function useNutritionDay(clientId: string, today: string) {
  const { data, failed, refresh } = useAnswer("nutrition", clientId, loadTargets);
  const { overview } = useAccount();
  // A workout started or cancelled meanwhile, a new target or a new date changes the answer.
  useFocusEffect(
    useCallback(() => {
      if (today) void refresh();
    }, [refresh, today]),
  );
  useEffect(() => onSyncTried((sentWorkout) => void (sentWorkout && refresh())), [refresh]);
  const [chosen, setChosen] = useState(() => readSaved<Chosen | null>("dayType", clientId));
  const trained = useStored(`trained:${clientId}:${today}`, () =>
    workouts.trainedOn(clientId, today),
  );
  // Targets saved on another day still hold, but that day's workouts don't.
  const ofToday = data?.date === today;
  const scheduled = ofToday ? data.scheduled : scheduledOn(overview.data?.calendar, today);
  const input = {
    localDate: today,
    sessionDates: trained || (ofToday && data.hasWorkout) ? [today] : [],
    scheduledDates: scheduled ? [today] : [],
  };
  const automatic = resolveDayType(input).dayType;
  const override =
    chosen?.localDate === today && chosen.dayType !== automatic ? chosen.dayType : null;
  const { dayType, source } = resolveDayType({ ...input, override });

  const choose = (next: DayType) => {
    const choice = next === automatic ? null : { localDate: today, dayType: next };
    setChosen(choice);
    writeSaved("dayType", clientId, choice);
  };
  return {
    loaded: data !== undefined,
    failed,
    refresh,
    level: data?.level ?? DEFAULT_NUTRITION_LEVEL,
    picks: data?.picks ?? [],
    dayType,
    source,
    target: (dayType === "training" ? data?.training : data?.rest) ?? null,
    otherTarget: (dayType === "training" ? data?.rest : data?.training) ?? null,
    choose,
    automatic,
  };
}
export type NutritionDay = ReturnType<typeof useNutritionDay>;

/** One-tap adds: usual meals for this time of day, then the coach's picks (PRD §12.3). */
export function useQuickAdds(
  clientId: string,
  today: string,
  picks: NutritionDay["picks"],
  exclude: string,
): QuickAdd[] {
  const recent = useAnswer("recentFood", clientId, loadRecent);
  const hour = useHour();
  const entries = useEntries(clientId, today);
  return quickAddsFor({
    recent: recent.data ?? [],
    entries,
    picks,
    hour,
    today,
    exclude: [exclude],
  });
}
