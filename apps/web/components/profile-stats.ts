"use client";

import { toLocalDateString } from "@formfuel/shared";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export interface MeStats {
  client: {
    workouts: number;
    thisMonth: number;
    week: { completed: number; target: number | null } | null;
  } | null;
  coach: { activeClients: number; plans: number; clientWorkoutsThisWeek: number } | null;
}

/** The profile's counts: undefined while loading, null when they couldn't load (offline). */
export function useMeStats(): MeStats | null | undefined {
  const [stats, setStats] = useState<MeStats | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await api.me.stats.$get({ query: { date: toLocalDateString() } });
        const next = res.ok ? await res.json() : null;
        if (live) setStats(next);
      } catch {
        if (live) setStats(null);
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  return stats;
}
