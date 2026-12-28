import type { Orm } from "@formfuel/db/orm";
import { listOf } from "@formfuel/db/orm-client";
import type { CoachingFormat } from "@formfuel/shared";

// Coaches' Profiles (what the people they invite and their clients see). Reads and writes go
// through Prisma 8.

/** A coach's Profile. Empty fields are null. */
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

const COLUMNS = [
  "headline",
  "bio",
  "location",
  "format",
  "specialties",
  "experienceYears",
  "checkIns",
  "languages",
  "certifications",
  "takingClients",
] as const;

export function profileService(getOrm: () => Orm) {
  const profiles = () => getOrm().orm.formfuel.CoachProfile.select(...COLUMNS);

  return {
    /** The coach's Profile, or null when they haven't written one. */
    async get(userId: string): Promise<CoachProfile | null> {
      const row = await profiles().first({ userId });
      return row && { ...row, specialties: listOf(row.specialties) };
    },

    /** Replaces the coach's Profile, creating it on the first save. */
    async save(userId: string, profile: CoachProfile): Promise<CoachProfile> {
      const row = await profiles().upsert({
        conflictOn: ["userId"],
        create: { userId, ...profile },
        update: profile,
      });
      return { ...row, specialties: listOf(row.specialties) };
    },
  };
}

export type ProfileService = ReturnType<typeof profileService>;
