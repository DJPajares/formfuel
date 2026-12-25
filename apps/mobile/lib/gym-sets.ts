import {
  cleanGymSets,
  type ExerciseAvailabilityRecord,
  type GymRecord,
  type GymSets,
} from "@formfuel/shared";
import { after, type LocalDb, type Outbox } from "./outbox";

// Which of a person's gyms have each exercise, as changed on this phone. A change is saved here at
// once, so it also works in the middle of a workout without signal, and syncs like any other.

type Change = Omit<ExerciseAvailabilityRecord, "exerciseId"> & { id: string };

/** What the server knows of a person's gyms and exercises. */
export type AvailabilityAnswer = {
  gyms: GymRecord[];
  exercises: (Omit<ExerciseAvailabilityRecord, "updatedAt"> & {
    name: string;
    primaryMuscles: string[];
    updatedAt: string | null;
  })[];
};

export function createGymSets(db: LocalDb, outbox: Outbox) {
  /** The person's changes made on this phone. */
  const changes = (clientId: string): Change[] =>
    db
      .all<{ body: string }>(
        `SELECT body FROM records WHERE clientId = ? AND refused = 0
         AND json_extract(body, '$.kind') = 'exerciseAvailability'`,
        clientId,
      )
      .map((row) => JSON.parse(row.body) as Change);

  return {
    changes,
    save(clientId: string, exerciseId: string, sets: GymSets, lastChange: string | null): void {
      outbox.save(clientId, [
        {
          kind: "exerciseAvailability",
          id: exerciseId,
          ...cleanGymSets(sets),
          updatedAt: after(lastChange ?? new Date(0).toISOString()),
        },
      ]);
    },
  };
}

/** The server's answer with this phone's newer changes in it, by exercise. */
export function mergeGymSets(
  answer: AvailabilityAnswer,
  changes: readonly Change[],
): Map<string, GymSets & { updatedAt: string | null }> {
  const known = new Set(answer.gyms.map((gym) => gym.id));
  const merged = new Map<string, GymSets & { updatedAt: string | null }>();
  const take = (id: string, sets: GymSets & { updatedAt: string | null }) => {
    const mine = merged.get(id);
    if (mine && (mine.updatedAt ?? "") >= (sets.updatedAt ?? "")) return;
    // Without the gyms removed since.
    merged.set(id, { ...cleanGymSets(sets, known), updatedAt: sets.updatedAt });
  };
  for (const exercise of answer.exercises) take(exercise.exerciseId, exercise);
  for (const change of changes) take(change.id, change);
  return merged;
}
