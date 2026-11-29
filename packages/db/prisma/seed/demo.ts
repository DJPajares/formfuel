/**
 * Demo data for local testing: a coach, their client and one 4-day upper/lower plan assigned to
 * the client. Every row has a fixed id, so seeding again updates rows instead of adding more.
 */

type SetSpec = { type: "warmup" | "working"; reps: [number, number]; rir?: number };

export interface DemoExercise {
  slug: string;
  restSeconds: number;
  sets: SetSpec[];
}

export interface DemoDay {
  title: string;
  description: string;
  exercises: DemoExercise[];
}

const warmup: SetSpec = { type: "warmup", reps: [8, 8] };
const working = (min: number, max: number, rir = 2): SetSpec => ({
  type: "working",
  reps: [min, max],
  rir,
});
const compound = (slug: string, min: number, max: number): DemoExercise => ({
  slug,
  restSeconds: 150,
  sets: [warmup, working(min, max), working(min, max), working(min, max)],
});
const accessory = (slug: string, min: number, max: number): DemoExercise => ({
  slug,
  restSeconds: 90,
  sets: [working(min, max, 1), working(min, max, 1), working(min, max, 1)],
});

export const DEMO_COACH = { name: "Demo Coach" };
export const DEMO_CLIENT = { name: "Demo Client" };

export const DEMO_PLAN = {
  title: "Upper / Lower, 4 days",
  description: "Two upper and two lower days. Add a rep before adding load.",
  weeklyTarget: 4,
  days: [
    {
      title: "Upper A",
      description: "Heavy press and row.",
      exercises: [
        compound("barbell-bench-press", 5, 8),
        compound("barbell-row", 6, 10),
        accessory("seated-dumbbell-shoulder-press", 8, 12),
        accessory("lat-pulldown", 10, 12),
        accessory("triceps-pushdown", 10, 15),
      ],
    },
    {
      title: "Lower A",
      description: "Squat focus.",
      exercises: [
        compound("back-squat", 5, 8),
        compound("romanian-deadlift", 6, 10),
        accessory("leg-press", 10, 15),
        accessory("lying-leg-curl", 10, 15),
        accessory("standing-calf-raise", 10, 15),
      ],
    },
    {
      title: "Upper B",
      description: "Vertical pull and incline press.",
      exercises: [
        compound("pull-up", 6, 10),
        compound("incline-dumbbell-press", 8, 12),
        accessory("seated-cable-row", 10, 12),
        accessory("dumbbell-lateral-raise", 12, 20),
        accessory("dumbbell-curl", 10, 15),
      ],
    },
    {
      title: "Lower B",
      description: "Hinge focus.",
      exercises: [
        compound("conventional-deadlift", 3, 6),
        compound("bulgarian-split-squat", 8, 12),
        accessory("hip-thrust", 8, 12),
        accessory("leg-extension", 12, 15),
        accessory("hanging-leg-raise", 10, 15),
      ],
    },
  ] satisfies DemoDay[],
};
