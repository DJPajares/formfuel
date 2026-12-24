import { toLocalDateString } from "@formfuel/shared";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** The hour on the phone's clock, read again when the app comes back on screen. */
export function useHour(): number {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    const listener = AppState.addEventListener("change", () => setHour(new Date().getHours()));
    return () => listener.remove();
  }, []);
  return hour;
}

/** The phone's calendar date, which moves on when the app comes back on screen after midnight. */
export function useToday(): string {
  const [today, setToday] = useState(toLocalDateString);
  useEffect(() => {
    const listener = AppState.addEventListener("change", () => setToday(toLocalDateString()));
    return () => listener.remove();
  }, []);
  return today;
}
