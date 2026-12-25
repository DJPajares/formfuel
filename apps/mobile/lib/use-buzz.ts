import { useEffect } from "react";
import { AppState, Vibration } from "react-native";
import { play } from "./sounds";
import { type AlertState, cancelRestAlert } from "./rest-alert";

/** Only for a timer that ends on screen, not when the app comes back long after. */
const JUST_NOW_MS = 3_000;

/**
 * Sounds and vibrates when a timer ends on screen. An exact alert does both by itself; one that would come late
 * is dropped, because the person has already been told.
 */
export function useBuzz(over: boolean, endsAt: number, alerts: AlertState | null): void {
  useEffect(() => {
    if (!over || alerts === "exact" || alerts === null) return;
    if (Date.now() - endsAt > JUST_NOW_MS || AppState.currentState !== "active") return;
    Vibration.vibrate([0, 300, 150, 300]);
    play("over");
    cancelRestAlert();
  }, [over, endsAt, alerts]);
}
