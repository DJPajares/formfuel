import { isMuscle, type Muscle } from "./muscles";
import type { LoadUnit } from "./units";

/** All visual card themes available in the Share Studio (web & mobile). */
export const SHARE_TEMPLATES = [
  "muscle",
  "sticker",
  "receipt",
  "funWeight",
  "rpg",
  "streak",
] as const;
export type ShareTemplate = (typeof SHARE_TEMPLATES)[number];

/** Target social platform / aspect ratio formats. */
export const SHARE_FORMATS = ["story", "post", "square", "sticker", "text"] as const;
export type ShareFormat = (typeof SHARE_FORMATS)[number];

export type ShareTone = "dark" | "light";

export interface ShareOptions {
  template: ShareTemplate;
  format: ShareFormat;
  tone: ShareTone;
  /** Show exact volume / load weights. Off hides kg/lb for privacy or beginners. */
  showWeights: boolean;
  /** Show individual exercise names (receipt / text). Off shows muscles only. */
  showExercises: boolean;
  /** Include optional "Coached by [Name]" credit when connected to a coach. */
  showCoach: boolean;
}

export interface ShareExerciseLine {
  name: string;
  sets: number;
  topSetLabel?: string;
}

export interface SharePrLine {
  exerciseName: string;
  detail: string;
}

/**
 * Data for sharing a single finished workout.
 * Privacy invariant (PRD §20.3): never includes readiness, soreness, pain flags, notes, or calories.
 */
export interface ShareWorkoutData {
  kind: "workout";
  title: string;
  localDate: string;
  durationMinutes: number;
  setsCompleted: number;
  volumeKg: number;
  unit: LoadUnit;
  primaryMuscles: readonly Muscle[];
  secondaryMuscles: readonly Muscle[];
  exercises: readonly ShareExerciseLine[];
  prs: readonly SharePrLine[];
  milestone?: number | null;
  streakWeeks?: number;
  coachName?: string | null;
}

/**
 * Data for sharing overall progress, streaks, and personal bests.
 * Privacy invariant (PRD §20.3): never includes readiness, soreness, pain flags, or nutrition logs.
 */
export interface ShareProgressData {
  kind: "progress";
  totalWorkouts: number;
  currentStreak: number;
  bestStreak: number;
  weeks: readonly { completed: number; target: number | null }[];
  primaryMuscles: readonly Muscle[];
  secondaryMuscles: readonly Muscle[];
  topPrs: readonly SharePrLine[];
  unit: LoadUnit;
  coachName?: string | null;
}

export type SharePayload = ShareWorkoutData | ShareProgressData;

/** Export dimensions for each visual format (1080px base width for crisp IG/TikTok/WhatsApp). */
export const SHARE_FORMAT_DIMENSIONS: Record<
  Exclude<ShareFormat, "text">,
  { width: number; height: number }
> = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
  sticker: { width: 1080, height: 1080 },
};

/**
 * Picks primary and secondary muscles for a Progress share card. Uses this week's logged muscle
 * sets when available; falls back to all-time trained exercises so the muscle map is never blank
 * at the start of a new week or after a rest week.
 */
export function progressMuscles(
  muscleSetsThisWeek: readonly { muscle: string; sets: number }[],
  exercises: readonly { primaryMuscles: readonly string[] }[],
): { primaryMuscles: Muscle[]; secondaryMuscles: Muscle[] } {
  const thisWeek = muscleSetsThisWeek.map((m) => m.muscle).filter(isMuscle);
  if (thisWeek.length > 0) {
    return {
      primaryMuscles: thisWeek.slice(0, 6),
      secondaryMuscles: thisWeek.slice(6),
    };
  }
  const counts = new Map<Muscle, number>();
  for (const ex of exercises) {
    for (const m of ex.primaryMuscles) {
      if (isMuscle(m)) counts.set(m, (counts.get(m) ?? 0) + 1);
    }
  }
  const ranked = [...counts.entries()].toSorted((a, b) => b[1] - a[1]).map(([muscle]) => muscle);
  return {
    primaryMuscles: ranked.slice(0, 6),
    secondaryMuscles: ranked.slice(6),
  };
}

export type VolumeThingKey =
  "goldenRetriever" | "grandPiano" | "compactCar" | "elephant" | "cityBus" | "blueWhale";

export interface VolumeComparison {
  key: VolumeThingKey;
  /** Rounded cleanly for display (whole number >= 10, else up to 1 decimal, min 0.5). */
  count: number;
  unitKg: number;
}

const VOLUME_THINGS: readonly { key: VolumeThingKey; minKg: number; unitKg: number }[] = [
  { key: "blueWhale", minKg: 45_000, unitKg: 100_000 },
  { key: "cityBus", minKg: 12_000, unitKg: 12_000 },
  { key: "elephant", minKg: 4_500, unitKg: 5_000 },
  { key: "compactCar", minKg: 1_500, unitKg: 1_300 },
  { key: "grandPiano", minKg: 500, unitKg: 350 },
  { key: "goldenRetriever", minKg: 1, unitKg: 30 },
];

/**
 * Translates total working volume (kg) into a playful, universally relatable real-world object.
 * Returns null when volumeKg <= 0 (e.g. bodyweight or timed sessions).
 */
export function volumeComparison(volumeKg: number): VolumeComparison | null {
  if (!Number.isFinite(volumeKg) || volumeKg <= 0) return null;
  const match =
    VOLUME_THINGS.find((thing) => volumeKg >= thing.minKg) ??
    VOLUME_THINGS[VOLUME_THINGS.length - 1]!;
  const raw = volumeKg / match.unitKg;
  const count = raw >= 10 ? Math.round(raw) : Math.max(0.5, Math.round(raw * 10) / 10);
  return { key: match.key, count, unitKg: match.unitKg };
}

export type QuestRankKey =
  | "freshStart"
  | "ironRegular"
  | "momentumBuilder"
  | "prHunter"
  | "consistencyChamp"
  | "unstoppable";

export type QuestBadgeKey =
  "showedUp" | "prUnlocked" | "onAStreak" | "milestoneHit" | "heavySession" | "coached";

export interface QuestStats {
  xp: number;
  level: number;
  /** 0 to 1 progress through the current level. */
  progress: number;
  rank: QuestRankKey;
  badges: QuestBadgeKey[];
}

const XP_PER_LEVEL = 250;

/**
 * Computes fun, effort-first gamification stats (XP, level, rank, badges) from a workout or
 * progress summary. Rewards showing up, sets, PRs, and streaks—never punishes rest or light loads.
 */
export function questStats(payload: SharePayload): QuestStats {
  const badges: QuestBadgeKey[] = [];
  let xp: number;
  let rank: QuestRankKey;

  if (payload.kind === "workout") {
    const prCount = payload.prs.length;
    const streak = Math.max(0, payload.streakWeeks ?? 0);
    const hasMilestone = Boolean(payload.milestone && payload.milestone > 0);
    xp =
      50 +
      Math.max(0, payload.setsCompleted) * 10 +
      prCount * 40 +
      (hasMilestone ? 100 : 0) +
      Math.min(streak, 12) * 15;

    badges.push("showedUp");
    if (prCount > 0) badges.push("prUnlocked");
    if (hasMilestone) badges.push("milestoneHit");
    else if (streak >= 2) badges.push("onAStreak");
    else if (payload.setsCompleted >= 12) badges.push("heavySession");
    if (payload.coachName && badges.length < 3) badges.push("coached");

    if (hasMilestone) rank = "unstoppable";
    else if (prCount >= 2) rank = "prHunter";
    else if (streak >= 4) rank = "consistencyChamp";
    else if (prCount === 1) rank = "momentumBuilder";
    else if (payload.setsCompleted >= 10) rank = "ironRegular";
    else rank = "freshStart";
  } else {
    xp =
      Math.max(0, payload.totalWorkouts) * 100 +
      Math.max(0, payload.currentStreak) * 50 +
      payload.topPrs.length * 30;

    if (payload.currentStreak >= 2) badges.push("onAStreak");
    if (payload.topPrs.length > 0) badges.push("prUnlocked");
    if (payload.totalWorkouts >= 10) badges.push("milestoneHit");
    if (badges.length === 0) badges.push("showedUp");

    if (payload.currentStreak >= 8 || payload.totalWorkouts >= 50) rank = "unstoppable";
    else if (payload.currentStreak >= 4) rank = "consistencyChamp";
    else if (payload.topPrs.length >= 3) rank = "prHunter";
    else if (payload.totalWorkouts >= 10) rank = "ironRegular";
    else if (payload.totalWorkouts >= 3) rank = "momentumBuilder";
    else rank = "freshStart";
  }

  const level = Math.max(1, Math.floor(xp / XP_PER_LEVEL) + 1);
  const progress = (xp % XP_PER_LEVEL) / XP_PER_LEVEL;
  return { xp, level, progress, rank, badges: badges.slice(0, 3) };
}

export interface ShareTextLabels {
  brand: string;
  duration: string;
  sets: string;
  volume?: string;
  funComparison?: string;
  prsHeader?: string;
  streakLine?: string;
  workoutsTotal?: string;
  coachedBy?: string;
  questLine?: string;
  progressTitle?: string;
  moreExercises?: (count: number) => string;
}

/**
 * Formats a clean, copyable text summary for WhatsApp, Telegram, Viber, and iMessage group chats.
 */
export function formatShareText(
  payload: SharePayload,
  options: Pick<ShareOptions, "template" | "showWeights" | "showExercises" | "showCoach">,
  labels: ShareTextLabels,
): string {
  const lines: string[] = [];

  if (payload.kind === "workout") {
    lines.push(`${payload.title} — ${labels.brand}`);
    const stats = [labels.duration, labels.sets];
    if (options.showWeights && labels.volume) stats.push(labels.volume);
    lines.push(stats.join(" · "));

    if (options.template === "funWeight" && options.showWeights && labels.funComparison) {
      lines.push(labels.funComparison);
    }
    if (options.template === "rpg" && labels.questLine) {
      lines.push(labels.questLine);
    }
    if (options.showExercises && payload.exercises.length > 0) {
      lines.push("");
      for (const ex of payload.exercises.slice(0, 6)) {
        const suffix = options.showWeights && ex.topSetLabel ? ` (${ex.topSetLabel})` : "";
        lines.push(`• ${ex.name} — ${ex.sets}×${suffix}`);
      }
      if (payload.exercises.length > 6 && labels.moreExercises) {
        lines.push(`• ${labels.moreExercises(payload.exercises.length - 6)}`);
      }
    }
    if (payload.prs.length > 0 && labels.prsHeader) {
      lines.push("");
      lines.push(`★ ${labels.prsHeader}`);
      for (const pr of payload.prs.slice(0, 3)) {
        lines.push(
          options.showWeights ? `  ${pr.exerciseName}: ${pr.detail}` : `  ${pr.exerciseName}`,
        );
      }
    }
    if (labels.streakLine) lines.push(labels.streakLine);
  } else {
    lines.push(labels.progressTitle ? `${labels.progressTitle} — ${labels.brand}` : labels.brand);
    const stats = [labels.workoutsTotal, labels.streakLine].filter(Boolean);
    if (stats.length > 0) lines.push(stats.join(" · "));
    if (options.template === "rpg" && labels.questLine) {
      lines.push(labels.questLine);
    }
    if (payload.topPrs.length > 0 && labels.prsHeader) {
      lines.push("");
      lines.push(`★ ${labels.prsHeader}`);
      for (const pr of payload.topPrs.slice(0, 3)) {
        lines.push(
          options.showWeights ? `  ${pr.exerciseName}: ${pr.detail}` : `  ${pr.exerciseName}`,
        );
      }
    }
  }

  if (options.showCoach && payload.coachName && labels.coachedBy) {
    lines.push("");
    lines.push(labels.coachedBy);
  }

  return lines.join("\n").trim();
}
