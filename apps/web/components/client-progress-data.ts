import { toLocalDateString } from "@formfuel/shared";
import { api } from "@/lib/api";

export interface ClientProgressWeek {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number | null;
  met: boolean;
  dates: string[];
}

export interface ClientProgressRecentPr {
  exerciseId: string;
  exerciseName: string;
  kind: "load" | "e1rm" | "reps";
  loadKg: number;
  reps: number;
  value: number;
  previous: number;
  localDate: string;
  sessionId: string;
}

export interface ClientProgressExercisePoint {
  localDate: string;
  bestE1rmKg: number | null;
  bestLoadKg: number;
  bestLoadReps: number;
  bestReps: number;
}

export interface ClientProgressExercise {
  exerciseId: string;
  exerciseName: string;
  primaryMuscles: string[];
  bestLoadKg: number;
  bestLoadReps: number;
  bestLoadDate: string;
  bestE1rmKg: number | null;
  bestE1rmLoadKg: number | null;
  bestE1rmReps: number | null;
  bestE1rmDate: string | null;
  bestReps: number;
  bestRepsLoadKg: number;
  bestRepsDate: string;
  sessionCount: number;
  latestDate: string;
  points: ClientProgressExercisePoint[];
}

export interface ClientProgress {
  totalWorkouts: number;
  streak: { current: number; best: number };
  weeks: ClientProgressWeek[];
  muscleSetsThisWeek: { muscle: string; sets: number }[];
  recentPr: ClientProgressRecentPr | null;
  exercises: ClientProgressExercise[];
}

export async function fetchClientProgress(
  clientId: string,
  date = toLocalDateString(),
): Promise<ClientProgress | null> {
  try {
    const res = await api.clients[":clientId"].progress.$get({
      param: { clientId },
      query: { date },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
