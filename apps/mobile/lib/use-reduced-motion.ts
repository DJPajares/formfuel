import { useSyncExternalStore } from "react";
import { AccessibilityInfo } from "react-native";

// One answer for the whole app, so what appears later knows it from its first frame. True until it
// is known, so nothing moves by mistake.
let still = true;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  still = next;
  for (const listener of listeners) listener();
};
void AccessibilityInfo.isReduceMotionEnabled()
  .then(set)
  .catch(() => undefined);
AccessibilityInfo.addEventListener("reduceMotionChanged", set);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether the phone asks for less motion. */
export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, () => still);
