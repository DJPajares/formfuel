/** A person's display name: the one name coaches, clients and invites show for them. */
export const PROFILE_LIMITS = { displayNameMax: 80 } as const;

/** Lengths for a coach's Profile, shared by the API's validation and the web form. */
export const COACH_PROFILE_LIMITS = {
  headlineMax: 80,
  bioMax: 600,
  locationMax: 60,
  specialtiesMax: 8,
  specialtyMax: 30,
  experienceYearsMax: 60,
  checkInsMax: 60,
  languagesMax: 80,
  certificationsMax: 160,
} as const;

export const COACHING_FORMATS = ["online", "in_person", "both"] as const;
export type CoachingFormat = (typeof COACHING_FORMATS)[number];
