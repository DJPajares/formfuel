/**
 * The muscle and equipment vocabulary for exercises and day muscle tags (PRD §7, §8). Exercises
 * store these ids; screens show the translated label for each id from the message catalog.
 */
export const MUSCLES = [
  "chest",
  "frontDelts",
  "sideDelts",
  "rearDelts",
  "traps",
  "upperBack",
  "lats",
  "lowerBack",
  "biceps",
  "triceps",
  "forearms",
  "abs",
  "obliques",
  "glutes",
  "quads",
  "hamstrings",
  "adductors",
  "abductors",
  "calves",
] as const;

export type Muscle = (typeof MUSCLES)[number];

export function isMuscle(value: string): value is Muscle {
  return (MUSCLES as readonly string[]).includes(value);
}

export const EQUIPMENT = [
  "barbell",
  "dumbbell",
  "kettlebell",
  "cable",
  "machine",
  "smithMachine",
  "ezBar",
  "trapBar",
  "band",
  "bodyweight",
] as const;

export type Equipment = (typeof EQUIPMENT)[number];

export function isEquipment(value: string): value is Equipment {
  return (EQUIPMENT as readonly string[]).includes(value);
}

/** Length limits for a coach's custom exercise (PRD §7.1), shared by the API and the form. */
export const EXERCISE_LIMITS = { name: 80, cue: 200, cues: 8, videoUrl: 500 } as const;
