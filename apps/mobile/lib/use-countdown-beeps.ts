import { useEffect } from "react";
import { play, prepareSounds } from "./sounds";

/** Beeps on each of the last few seconds of the get-ready count and of the set itself. */
const BEEP_FROM_SECONDS = 3;
/** A beep the phone held back, say behind a lock, is dropped rather than played late. */
const LATE_MS = 500;

/**
 * The sounds of a timed set that is running: 3-2-1 before it starts, "go", and 3-2-1 before it
 * ends. The end itself is `useBuzz`. `startsAt` is null while it is paused or not started.
 */
export function useCountdownBeeps(startsAt: number | null, seconds: number): void {
  useEffect(() => {
    if (startsAt === null) return;
    prepareSounds();
    const endsAt = startsAt + seconds * 1000;
    const due: { at: number; sound: "tick" | "go" }[] = [{ at: startsAt, sound: "go" }];
    for (let left = 1; left <= BEEP_FROM_SECONDS; left += 1) {
      due.push({ at: startsAt - left * 1000, sound: "tick" });
      // No 3-2-1 over a set this short: it would beep the whole time.
      if (seconds > BEEP_FROM_SECONDS * 2) due.push({ at: endsAt - left * 1000, sound: "tick" });
    }
    const now = Date.now();
    const timers = due
      // Going on after a pause: what was before it has sounded.
      .filter(({ at }) => at > now - LATE_MS)
      .map(({ at, sound }) =>
        setTimeout(() => {
          if (Date.now() - at < LATE_MS) play(sound);
        }, at - now),
      );
    return () => timers.forEach(clearTimeout);
  }, [startsAt, seconds]);
}
