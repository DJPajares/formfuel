import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { onReconnect } from "./reconnect";
import { readSaved, type SavedName, writeSaved } from "./saved";
import { currentSession, savedAccount } from "./supabase";
import { onSyncTried } from "./sync";

export type Answer<T> = {
  /** The newest answer on this phone, or undefined when there is none yet. */
  data: T | undefined;
  /** The last try didn't get through, so `data` is a saved copy or missing. */
  failed: boolean;
  /** Asks the server again. */
  refresh: () => Promise<void>;
  /** Asks after a change was saved: an answer already on its way may not have it. */
  renew: () => Promise<void>;
};

/**
 * An answer from the API that shows its saved copy at once and refreshes when the screen opens and
 * whenever the server may be reachable again. `load` must be stable and throw when it fails.
 * Without a name nothing is kept on the phone, such as for another person's records.
 */
export function useAnswer<T>(
  name: SavedName | null,
  clientId: string,
  load: (session: Session) => Promise<T>,
  /** The answer counts workouts: ask again once the server has new ones. */
  { withWorkouts = false } = {},
): Answer<T> {
  const [state, setState] = useState(() => ({
    data: name === null ? undefined : readSaved<T>(name, clientId),
    failed: null as { load: (session: Session) => Promise<T> } | null,
  }));
  const inFlight = useRef<{ load: typeof load; done: Promise<void> } | null>(null);

  const refresh = useCallback(() => {
    const run = async () => {
      try {
        const session = await currentSession();
        if (session?.user.id !== clientId) throw new Error("no_session");
        const data = await load(session);
        // Signed out meanwhile: nothing of theirs stays on the phone.
        if (savedAccount()?.id !== clientId) return;
        // Something else is asked for by now, such as another day.
        if (inFlight.current?.load !== load) return;
        if (name !== null) writeSaved(name, clientId, data);
        setState({ data, failed: null });
      } catch {
        if (inFlight.current?.load === load) setState((last) => ({ ...last, failed: { load } }));
      }
    };
    const running = inFlight.current;
    if (running?.load === load) return running.done;
    const done = (running?.done ?? Promise.resolve()).then(run).finally(() => {
      if (inFlight.current?.done === done) inFlight.current = null;
    });
    inFlight.current = { load, done };
    return done;
  }, [name, clientId, load]);

  useEffect(() => {
    void refresh();
    return onReconnect(() => void refresh());
  }, [refresh]);

  // What is asked for may change while a change is being saved, such as to another month.
  const newest = useRef(refresh);
  useEffect(() => {
    newest.current = refresh;
  }, [refresh]);
  const renew = useCallback(
    () => (inFlight.current?.done ?? Promise.resolve()).then(() => newest.current()),
    [],
  );
  useEffect(() => {
    if (!withWorkouts) return;
    return onSyncTried((sentWorkout) => {
      if (sentWorkout) void renew();
    });
  }, [withWorkouts, renew]);

  // A failure counts only for what is asked for now, not for another month or day.
  return { data: state.data, failed: state.failed?.load === load, refresh, renew };
}
