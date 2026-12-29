"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "@/lib/api";
import { startPull } from "@/lib/offline/pull";
import { startSync } from "@/lib/offline/sync";
import { clearCachedOverviews, clearOfflineStore } from "@/lib/sign-out";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

export interface Me {
  id: string;
  displayName: string;
  unitPreference: "kg" | "lb";
  isCoach: boolean;
  /** Solo mode is on (PRD §19). It is in effect while the user trains with their own plan. */
  selfCoached: boolean;
  hasActiveCoach: boolean;
  /**
   * Whose plan the user trains with: one of their coaches, their own id (solo), or null. Missing
   * from an account saved on this device before coaches could be switched.
   */
  trainingWith?: string | null;
  /** Days a week they can train, for the block fit check (PRD §8.5). Missing from an older cache. */
  trainingDaysPerWeek?: number | null;
}

export type MeState =
  | { kind: "notConfigured" }
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "failed" }
  | { kind: "ready"; me: Me };

interface MeContextValue {
  state: MeState;
  /** Loads the account again, for example after an invite is accepted. */
  reload: () => Promise<void>;
  /** Shows an account the API just returned (from `PATCH /me`), without loading it again. */
  setMe: (me: Me) => void;
}

const MeContext = createContext<MeContextValue | null>(null);

/** Who is signed in, loaded once for the whole app and refreshed on sign-in and sign-out. */
export function MeProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MeState>(
    isAuthConfigured ? { kind: "loading" } : { kind: "notConfigured" },
  );

  // Each load gets a number; only the latest may set state, so a slow older response can't
  // overwrite a newer one.
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    const apply = (next: MeState | ((prev: MeState) => MeState)) => {
      if (id === latest.current) setState(next);
    };
    // A failed load keeps what is already showing, or falls back to the account saved on this
    // device, so going offline never replaces the page with an error (PRD §20.1).
    // When the session is known, only that user's account may be kept, so a second person who
    // signs in on a shared device never sees the previous person's account.
    const keepOrCached = (userId?: string) => {
      const mine = (me: Me) => userId === undefined || me.id === userId;
      return (prev: MeState): MeState => {
        if (prev.kind === "ready" && mine(prev.me)) return prev;
        const cached = readCachedMe();
        if (cached && mine(cached)) return { kind: "ready", me: cached };
        if (cached) clearCachedMe();
        return { kind: "failed" };
      };
    };

    const { data, error } = await getSupabase().auth.getSession();
    if (!data.session) {
      // No session and no error means signed out. An error here is usually a token refresh that
      // failed for lack of network, which is not a sign-out.
      if (error) return apply(keepOrCached());
      clearCachedMe();
      return apply({ kind: "signedOut" });
    }
    const keep = keepOrCached(data.session.user.id);
    try {
      const res = await api.me.$get();
      if (res.status === 401) {
        clearCachedMe();
        return apply({ kind: "signedOut" });
      }
      if (!res.ok) return apply(keep);
      const body = await res.json();
      const {
        id: userId,
        displayName,
        unitPreference,
        isCoach,
        selfCoached,
        hasActiveCoach,
        trainingWith,
      } = body;
      const me: Me = {
        id: userId,
        displayName,
        unitPreference,
        isCoach,
        selfCoached,
        hasActiveCoach,
        trainingWith,
      };
      cacheMe(me);
      apply({ kind: "ready", me });
    } catch {
      apply(keep);
    }
  }, []);

  const setMe = useCallback((me: Me) => {
    // Newer than any load still in flight, so a slower older response can't overwrite it.
    latest.current++;
    if (readCachedMe()?.displayName !== me.displayName) clearCachedOverviews();
    cacheMe(me);
    setState({ kind: "ready", me });
  }, []);

  useEffect(() => {
    if (!isAuthConfigured) return;
    // INITIAL_SESSION fires on subscribe, so this also does the first load. Supabase calls made
    // inside this callback can deadlock, hence the setTimeout.
    const { data } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        clearCachedMe();
        // Also when the session ends without the sign-out button (expired, or another tab).
        setTimeout(() => void clearOfflineStore(), 0);
      }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "SIGNED_OUT") {
        setTimeout(() => void reload(), 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [reload]);

  // Changes saved on this device sync for whoever is signed in (PRD §20.1).
  const userId = state.kind === "ready" ? state.me.id : null;
  useEffect(() => startSync(userId), [userId]);
  useEffect(() => (userId ? startPull(userId) : undefined), [userId]);

  const value = useMemo(() => ({ state, reload, setMe }), [state, reload, setMe]);
  return <MeContext value={value}>{children}</MeContext>;
}

export function useMe(): MeContextValue {
  const value = useContext(MeContext);
  if (!value) throw new Error("useMe must be used inside <MeProvider>");
  return value;
}

export type View = "client" | "coach";

const VIEW_KEY = "formfuel:view";
const ME_KEY = "formfuel:me";

// The account summary is saved on this device so the app opens offline. It holds only what the
// shell needs (user id, name, units, roles) and is removed on sign-out.
function readCachedMe(): Me | undefined {
  try {
    const raw = localStorage.getItem(ME_KEY);
    return raw ? (JSON.parse(raw) as Me) : undefined;
  } catch {
    return undefined;
  }
}

function cacheMe(me: Me): void {
  try {
    localStorage.setItem(ME_KEY, JSON.stringify(me));
  } catch {
    // Without storage the app just needs the network to open.
  }
}

function clearCachedMe(): void {
  // The saved plan overview belongs to the same account, so it goes too.
  clearCachedOverviews();
  try {
    localStorage.removeItem(ME_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** The user plans their own training now: solo mode is on and they train with their own plan. */
export function isSolo(me: Me): boolean {
  // An account saved on this device before solo mode existed has no selfCoached, and one saved
  // before coaches could be switched has no trainingWith (solo then waited for no coach).
  if (me.selfCoached !== true) return false;
  return me.trainingWith === undefined ? !me.hasActiveCoach : me.trainingWith === me.id;
}

/** Which views the user can open: coach with coach capability, client for every non-coach or a
 * coach with an active coach or in solo mode (PRD §3.6). */
export function viewsFor(me: Me): View[] {
  return [
    ...(me.isCoach ? (["coach"] as const) : []),
    ...(!me.isCoach || me.hasActiveCoach || isSolo(me) ? (["client"] as const) : []),
  ];
}

/** Where a solo user sets their own plan and targets: their own entry in the coach view. */
export const soloSetupHref = (me: Me) => `/coach/clients?client=${me.id}`;

/** The view to open from `/`: the last one used on this device if still allowed, else the first. */
export function homeViewFor(me: Me): View {
  const views = viewsFor(me);
  let last: string | null = null;
  try {
    last = localStorage.getItem(VIEW_KEY);
  } catch {
    // Storage can be blocked; fall back to the first view.
  }
  return views.find((view) => view === last) ?? views[0]!;
}

export function rememberView(view: View): void {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Not remembering the view is harmless.
  }
}

export const VIEW_HOME: Record<View, string> = { client: "/today", coach: "/coach/clients" };
