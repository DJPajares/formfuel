import { toLocalDateString } from "@formfuel/shared";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

/** Calls back when an hour starts, and when the app comes back on screen. Returns a cleanup. */
function onHour(callback: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    const next = new Date();
    next.setHours(next.getHours() + 1, 0, 0, 100);
    timer = setTimeout(() => {
      callback();
      wait();
    }, next.getTime() - Date.now());
  };
  wait();
  const listener = AppState.addEventListener("change", callback);
  return () => {
    clearTimeout(timer);
    listener.remove();
  };
}

/** The hour on the phone's clock. */
export function useHour(): number {
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => onHour(() => setHour(new Date().getHours())), []);
  return hour;
}

/** The phone's calendar date, which moves on at midnight, also while the app stays open. */
export function useToday(): string {
  const [today, setToday] = useState(toLocalDateString);
  useEffect(() => onHour(() => setToday(toLocalDateString())), []);
  return today;
}
