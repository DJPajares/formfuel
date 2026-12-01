/**
 * In-context feedback (PRD §15) and the readiness pulse (PRD §16). Notes and pain flags are
 * written on the device, offline, and synced like sets. Pain flags, energy and soreness are
 * sensitive health-adjacent data (PRD §20.3): never in URLs, logs or analytics.
 */

/**
 * What a client attaches a note to from a workout: the session, or one exercise of it. The data
 * model also has plan day and plan exercise subjects, and substitution and check-in kinds.
 */
export const CLIENT_NOTE_SUBJECTS = ["session", "loggedExercise"] as const;
export const CLIENT_NOTE_KINDS = ["note", "pain"] as const;
export type WorkoutNoteKind = (typeof CLIENT_NOTE_KINDS)[number];

export const NOTE_LIMITS = { bodyMaxLength: 500 } as const;

/** Energy and soreness, each one tap from 1 to 5 (PRD §16). */
export const READINESS_SCALE = [1, 2, 3, 4, 5] as const;
export const READINESS_MIN = 1;
export const READINESS_MAX = 5;

/** A client's note on a session, or on one exercise of it, as the device and the API exchange it. */
export interface WorkoutNoteRecord {
  id: string;
  subject: (typeof CLIENT_NOTE_SUBJECTS)[number];
  /** The session. */
  subjectId: string;
  /** For `loggedExercise`: the exercise's position in the day. Null for `session`. */
  subjectPosition: number | null;
  /** The exercise's name (or the workout's title) as the client saw it, kept with the note. */
  subjectName: string | null;
  noteKind: WorkoutNoteKind;
  body: string;
  /** ISO timestamp from the device clock; the latest wins on sync (PRD §20.1). */
  updatedAt: string;
  deletedAt: string | null;
}
