import { toLocalDateString, weekOf } from "@formfuel/shared";
import { api } from "@/lib/api";

export interface DigestReadiness {
  energy: number | null;
  soreness: number | null;
  checks: number;
}

export interface DigestWorkout {
  id: string;
  localDate: string;
  title: string | null;
  completed: boolean;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  prCount: number;
  painFlags: number;
}

export interface DigestPr {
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

export interface Digest {
  weekStart: string;
  weekEnd: string;
  completed: number;
  target: number | null;
  /** Calendar mode (PRD §8.3): the week's scheduled workouts that were missed. */
  missed: { id: string; localDate: string; title: string }[];
  workouts: DigestWorkout[];
  prs: DigestPr[];
  painFlags: { total: number; open: number };
  readiness: DigestReadiness;
  previousReadiness: DigestReadiness;
  foodLogDays: number;
}

export const DIGEST_SECTIONS = ["workouts", "prs", "care", "readiness"] as const;
export type DigestSection = (typeof DIGEST_SECTIONS)[number];

export function isDigestSection(value: string): value is DigestSection {
  return (DIGEST_SECTIONS as readonly string[]).includes(value);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Accepts a valid calendar YYYY-MM-DD query param (snapped to Monday, clamped to `fallback` so
 * future weeks can't bypass navigation guards) or falls back to this week.
 */
export function parseWeekParam(value: string | null | undefined, fallback: string): string {
  if (!value || !ISO_DATE_RE.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    return fallback;
  }
  const snapped = weekOf(value).start;
  return snapped > fallback ? fallback : snapped;
}

export const utcDate = (localDate: string) => new Date(`${localDate}T00:00:00Z`);

export function digestSectionHref(clientId: string, section: DigestSection, week: string): string {
  return `/coach/clients/${encodeURIComponent(clientId)}/digest/${section}?week=${encodeURIComponent(week)}`;
}

export function digestRootHref(clientId: string, week: string): string {
  return `/coach/clients/${encodeURIComponent(clientId)}/digest?week=${encodeURIComponent(week)}`;
}

export async function fetchDigest(clientId: string, week: string): Promise<Digest | null> {
  try {
    const res = await api.clients[":clientId"].digest.$get({
      param: { clientId },
      // The viewer's today, so a workout still ahead this week isn't counted as missed.
      query: { week, date: toLocalDateString() },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
