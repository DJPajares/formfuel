import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** The time, ticking until `until`, and at once when the app is back on screen. */
export function useNow(until: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (time >= until) clearInterval(timer);
    };
    const timer = setInterval(tick, 250);
    tick();
    const appState = AppState.addEventListener("change", tick);
    return () => {
      clearInterval(timer);
      appState.remove();
    };
  }, [until]);
  return now;
}
