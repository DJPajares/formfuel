// "Available at" (2026-12-08): a client's own free-text list of the gyms, branches or places where
// they can do an exercise, for example "Anytime Fitness Labrador Park". One per person per
// exercise; it follows the exercise into every plan and workout. The client edits it; their coach
// reads it.

export const AVAILABILITY_LIMITS = { textMaxLength: 300 } as const;

/**
 * A client's "Available at" for one exercise, as the device and the API exchange it. `text` is
 * trimmed; empty means cleared (kept, so a clear syncs like any change).
 */
export interface ExerciseAvailabilityRecord {
  exerciseId: string;
  text: string;
  /** ISO timestamp from the device clock; the latest wins on sync (PRD §20.1). */
  updatedAt: string;
}

/** Puts the text on one line (every run of spaces and line breaks becomes one space), trims it
 * and caps it at the limit. */
export function normalizeAvailability(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, AVAILABILITY_LIMITS.textMaxLength).trim();
}
