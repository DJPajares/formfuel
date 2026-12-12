"use client";

import { toLocalDateString } from "@formfuel/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { writeCache } from "@/lib/offline/food";

export const ME_STATS_CACHE_KEY = "me-stats";

export interface MeStats {
  client: {
    workouts: number;
    thisMonth: number;
    week: { completed: number; target: number | null };
    streak: { current: number; best: number };
  } | null;
  coach: { activeClients: number; plans: number; clientWorkoutsThisWeek: number } | null;
}

/** The profile's counts: undefined while loading, null when they couldn't load (offline). */
export function useMeStats(clientId?: string | null): MeStats | null | undefined {
  const [stats, setStats] = useState<MeStats | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await api.me.stats.$get({ query: { date: toLocalDateString() } });
        const next = res.ok ? await res.json() : null;
        if (next && clientId) {
          void writeCache(clientId, ME_STATS_CACHE_KEY, next).catch(() => undefined);
        }
        if (live) setStats(next);
      } catch {
        if (live) setStats(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [clientId]);
  return stats;
}
