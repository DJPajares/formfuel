import { isGoogleReturn } from "../lib/google";

/** Google sign-in ends with a link back to the app, which the sign-in screen itself reads. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (!isGoogleReturn(path)) return path;
  // The phone closed the app meanwhile: start as usual, and the person can try again.
  return initial ? "/" : null;
}
