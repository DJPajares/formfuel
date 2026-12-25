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

const EMPTY_PROFILE: CoachProfile = {
  headline: null,
  bio: null,
  location: null,
  format: null,
  specialties: [],
  experienceYears: null,
  checkIns: null,
  languages: null,
  certifications: null,
  takingClients: true,
};

const loadMyProfile = async (session: Session) => {
  const res = await api.me["coach-profile"].$get({}, as(session));
  if (!res.ok) throw new Error("coach_profile_failed");
  return (await res.json()).profile ?? EMPTY_PROFILE;
};

/** What the signed-in coach tells about themselves, empty before they save anything. */
export const useMyCoachProfile = () => useAnswer(null, useAccount().account.id, loadMyProfile);

/** Changes part of the coach's own profile. False when it couldn't be saved. */
export async function saveCoachProfile(
  accountId: string,
  change: Partial<CoachProfile>,
): Promise<boolean> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return false;
    // The server takes the profile whole: start from its newest, which another device may have set.
    const json = { ...(await loadMyProfile(session)), ...change };
    return (await api.me["coach-profile"].$put({ json }, as(session))).ok;
  } catch {
    return false;
  }
}
