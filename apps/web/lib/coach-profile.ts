import type { CoachingFormat } from "@formfuel/shared";

/** A coach's Profile as the API returns it (`CoachProfile`). Empty fields are null. */
export interface CoachProfile {
  headline: string | null;
  bio: string | null;
  location: string | null;
  format: CoachingFormat | null;
  specialties: string[];
  experienceYears: number | null;
  checkIns: string | null;
  languages: string | null;
  certifications: string | null;
  takingClients: boolean;
}

export const EMPTY_COACH_PROFILE: CoachProfile = {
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

/** True when the coach wrote anything a client would see beyond their name. */
export function hasCoachDetails(profile: CoachProfile | null): profile is CoachProfile {
  if (!profile) return false;
  return Boolean(
    profile.headline ||
    profile.bio ||
    profile.location ||
    profile.format ||
    profile.specialties.length > 0 ||
    profile.experienceYears !== null ||
    profile.checkIns ||
    profile.languages ||
    profile.certifications,
  );
}
