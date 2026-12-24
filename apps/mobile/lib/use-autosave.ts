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
  const { value, state } = useSyncExternalStore(saver.subscribe, saver.read);
  /** Leaves the page, once the person has asked to. */
  const go = useRef<(() => void) | null>(null);
  const [stuck, setStuck] = useState(false);
  const [dropped, setDropped] = useState(false);
  const unsaved = state !== "saved" && !dropped;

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

  const stay = () => {
    go.current = null;
    setStuck(false);
  };
  return {
    value,
    state,
    change: saver.change,
    save: saver.flush,
    /** Set when the person tried to leave and the save didn't get through. */
    leaving: stuck && unsaved ? { stay, drop: () => setDropped(true) } : null,
  };
}
