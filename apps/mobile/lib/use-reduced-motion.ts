import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** Whether the phone asks for less motion. True until it is known, so nothing moves by mistake. */
export function useReducedMotion(): boolean {
  const [still, setStill] = useState(true);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill);
    const change = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
    return () => change.remove();
  }, []);
  return still;
}
