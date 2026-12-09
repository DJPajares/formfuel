/**
 * Whose plan a client trains with (one coach at a time). `chosen` is the client's own pick: one
 * of their active coaches, or their own id for solo mode. A pick that no longer holds (the coach
 * ended, solo was turned off) falls back to their oldest active coach, else solo, else nobody.
 * Coaches are never told which one the client picked.
 */
export function resolveTrainingWith(input: {
  clientId: string;
  chosen: string | null;
  /** Solo mode is on (the client plans for themselves). */
  solo: boolean;
  /** The client's active coaches' ids, oldest relationship first. */
  coachIds: readonly string[];
}): string | null {
  const { clientId, chosen, solo, coachIds } = input;
  if (chosen !== null) {
    if (chosen === clientId ? solo : coachIds.includes(chosen)) return chosen;
  }
  return coachIds[0] ?? (solo ? clientId : null);
}

/** The client may train with `coachId`: one of their active coaches, or themselves when solo. */
export function canTrainWith(input: {
  clientId: string;
  coachId: string;
  solo: boolean;
  coachIds: readonly string[];
}): boolean {
  const { clientId, coachId, solo, coachIds } = input;
  return coachId === clientId ? solo : coachIds.includes(coachId);
}
