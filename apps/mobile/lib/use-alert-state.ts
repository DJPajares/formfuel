import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { type AlertState, alertState } from "./rest-alert";

/** Whether rest alerts will come on time, checked again after a visit to the phone's settings. */
export function useAlertState(): AlertState | null {
  const [state, setState] = useState<AlertState | null>(null);
  useEffect(() => {
    let active = true;
    const check = () =>
      void alertState().then(
        (next) => active && setState(next),
        () => undefined,
      );
    check();
    // Android's permission question also takes the app off screen, so its answer lands here too.
    const appState = AppState.addEventListener("change", (next) => next === "active" && check());
    return () => {
      active = false;
      appState.remove();
    };
  }, []);
  return state;
}
