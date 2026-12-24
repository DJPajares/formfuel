import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePreventRemove } from "expo-router";
import { AppState } from "react-native";
import { Autosave, type SaveResult } from "./autosave";
import { onReconnect } from "./reconnect";

/**
 * Keeps a value that saves itself (see `Autosave`). It also saves when the app leaves the screen
 * and tries again once back online. Leaving the page waits for the save; when that fails, `leaving`
 * asks whether to stay.
 */
export function useAutosave<T>(initial: T, send: (value: T) => Promise<SaveResult>) {
  const [saver] = useState(() => new Autosave(initial, send));
  const { value, state, version } = useSyncExternalStore(saver.subscribe, saver.read);
  /** Leaves the page, once the person has asked to. */
  const go = useRef<(() => void) | null>(null);
  const [stuck, setStuck] = useState(false);
  const unsaved = state !== "saved";

  useEffect(() => {
    const stop = onReconnect(() => void saver.flush());
    const app = AppState.addEventListener("change", (next) => {
      if (next !== "active") void saver.flush();
    });
    return () => {
      stop();
      app.remove();
      void saver.flush();
    };
  }, [saver]);

  usePreventRemove(unsaved, ({ repeat }) => {
    go.current = repeat;
    void saver.flush().then((saved) => {
      if (!saved && go.current) setStuck(true);
    });
  });
  // The page can be left only once this has rendered without anything unsaved.
  useEffect(() => {
    if (unsaved) return;
    go.current?.();
    go.current = null;
  }, [unsaved]);

  // Given up on: decided once this has rendered, as a save may get through at any moment.
  const [abandoned, setAbandoned] = useState<{ leave: () => void } | null>(null);
  useEffect(() => {
    if (!unsaved) abandoned?.leave();
  }, [unsaved, abandoned]);

  const stay = () => {
    go.current = null;
    setStuck(false);
  };
  return {
    value,
    state,
    change: saver.change,
    version,
    retry: saver.retry,
    adopt: saver.adopt,
    /** Leaves the page without what isn't saved yet, such as once it is deleted. */
    abandon: (leave: () => void) => {
      saver.discard();
      setAbandoned({ leave });
    },
    /** Set when the person tried to leave and the save didn't get through. */
    leaving: stuck && unsaved ? { stay, drop: saver.discard } : null,
  };
}
