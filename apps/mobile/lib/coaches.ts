import type { Session } from "@supabase/supabase-js";
import { useAccount } from "./account";
import { api, as } from "./api";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// Who coaches the signed-in client (PRD §14.1). Another person's profile isn't kept on the phone.

const loadCoaches = async (session: Session) => {
  const res = await api.me.coaches.$get({}, as(session));
  if (!res.ok) throw new Error("coaches_failed");
  return res.json();
};
export type Coach = Awaited<ReturnType<typeof loadCoaches>>["coaches"][number];
export type CoachProfile = NonNullable<Coach["profile"]>;

export const useCoaches = () => useAnswer(null, useAccount().account.id, loadCoaches);

/** Stops training with a coach. False when it couldn't be done. */
export async function leaveCoach(accountId: string, coachId: string): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return false;
    const res = await api.me.coaches[":coachId"].$delete({ param: { coachId } }, as(session));
    return res.ok;
  } catch {
    return false;
  }
}

/** Whether the coach wrote anything a client would see beyond their name. */
export const hasCoachDetails = (profile: CoachProfile | null): profile is CoachProfile =>
  profile !== null &&
  (profile.specialties.length > 0 ||
    profile.experienceYears !== null ||
    [
      profile.headline,
      profile.bio,
      profile.location,
      profile.format,
      profile.checkIns,
      profile.languages,
      profile.certifications,
    ].some(Boolean));

/**
 * Trains with another coach's plan, or with their own by their own id. Nothing is deleted. False
 * when it couldn't be done.
 */
export async function trainWith(accountId: string, coachId: string): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return false;
    const res = await api.me["training-with"].$put({ json: { coachId } }, as(session));
    return res.ok;
  } catch {
    return false;
  }
}
