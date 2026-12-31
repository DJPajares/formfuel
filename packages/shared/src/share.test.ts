import { describe, expect, it } from "vitest";
import {
  formatShareText,
  progressMuscles,
  questStats,
  SHARE_FORMATS,
  SHARE_TEMPLATES,
  type ShareProgressData,
  type ShareWorkoutData,
  volumeComparison,
} from "./share";
import { renderShareCardSvg, type ShareSvgCopy } from "./share-svg";

const WORKOUT: ShareWorkoutData = {
  kind: "workout",
  title: "Upper Body Push",
  localDate: "2026-12-31",
  durationMinutes: 46,
  setsCompleted: 12,
  volumeKg: 3_900,
  unit: "kg",
  primaryMuscles: ["chest", "frontDelts"],
  secondaryMuscles: ["triceps"],
  exercises: [
    { name: "Incline Dumbbell Press", sets: 4, topSetLabel: "24 kg × 10" },
    { name: "Overhead Press", sets: 4, topSetLabel: "40 kg × 8" },
    { name: "Tricep Pushdown", sets: 4, topSetLabel: "25 kg × 12" },
  ],
  prs: [{ exerciseName: "Incline Dumbbell Press", detail: "24 kg × 10" }],
  streakWeeks: 4,
  coachName: "Coach Ana",
};

const PROGRESS: ShareProgressData = {
  kind: "progress",
  totalWorkouts: 24,
  currentStreak: 6,
  bestStreak: 6,
  weeks: [
    { completed: 3, target: 3 },
    { completed: 4, target: 3 },
  ],
  primaryMuscles: ["chest", "upperBack"],
  secondaryMuscles: ["biceps"],
  topPrs: [{ exerciseName: "Back Squat", detail: "100 kg × 5" }],
  unit: "kg",
  coachName: "Coach Ana",
};

describe("volumeComparison", () => {
  it("returns null for zero or negative volume", () => {
    expect(volumeComparison(0)).toBeNull();
    expect(volumeComparison(-100)).toBeNull();
    expect(volumeComparison(Number.NaN)).toBeNull();
  });

  it("picks relatable everyday objects across small, medium, and large volumes", () => {
    expect(volumeComparison(300)).toEqual({ key: "goldenRetriever", count: 10, unitKg: 30 });
    expect(volumeComparison(700)).toEqual({ key: "grandPiano", count: 2, unitKg: 350 });
    expect(volumeComparison(2_600)).toEqual({ key: "compactCar", count: 2, unitKg: 1_300 });
    expect(volumeComparison(7_500)).toEqual({ key: "elephant", count: 1.5, unitKg: 5_000 });
    expect(volumeComparison(24_000)).toEqual({ key: "cityBus", count: 2, unitKg: 12_000 });
    expect(volumeComparison(100_000)).toEqual({ key: "blueWhale", count: 1, unitKg: 100_000 });
  });
});

describe("questStats", () => {
  it("rewards showing up, sets, PRs, and streaks for a workout", () => {
    const q = questStats(WORKOUT);
    expect(q.xp).toBe(50 + 120 + 40 + 60);
    expect(q.level).toBe(2);
    expect(q.progress).toBeCloseTo(20 / 250);
    expect(q.rank).toBe("consistencyChamp");
    expect(q.badges).toEqual(["showedUp", "prUnlocked", "onAStreak"]);
  });

  it("handles a beginner bodyweight session warmly with zero weights or PRs", () => {
    const q = questStats({
      ...WORKOUT,
      setsCompleted: 4,
      volumeKg: 0,
      prs: [],
      streakWeeks: 0,
      coachName: null,
    });
    expect(q.xp).toBe(90);
    expect(q.level).toBe(1);
    expect(q.rank).toBe("freshStart");
    expect(q.badges).toEqual(["showedUp"]);
  });

  it("computes progress XP and rank from total workouts and streaks", () => {
    const q = questStats(PROGRESS);
    expect(q.xp).toBe(24 * 100 + 6 * 50 + 30);
    expect(q.rank).toBe("consistencyChamp");
    expect(q.badges).toEqual(["onAStreak", "prUnlocked", "milestoneHit"]);
  });
});

describe("formatShareText", () => {
  const labels = {
    brand: "FormFuel",
    duration: "46 min",
    sets: "12 sets",
    volume: "3,900 kg",
    funComparison: "Moved the weight of 3 compact cars!",
    prsHeader: "1 new PR",
    streakLine: "4-week streak",
    coachedBy: "Coached by Coach Ana",
    questLine: "+270 XP · Level 2",
  };

  it("respects showWeights, showExercises, and showCoach privacy toggles", () => {
    const full = formatShareText(
      WORKOUT,
      { template: "muscle", showWeights: true, showExercises: true, showCoach: true },
      labels,
    );
    expect(full).toContain("3,900 kg");
    expect(full).toContain("Incline Dumbbell Press — 4× (24 kg × 10)");
    expect(full).toContain("Coached by Coach Ana");

    const privateText = formatShareText(
      WORKOUT,
      { template: "muscle", showWeights: false, showExercises: false, showCoach: false },
      labels,
    );
    expect(privateText).not.toContain("3,900 kg");
    expect(privateText).not.toContain("24 kg");
    expect(privateText).not.toContain("Overhead Press");
    expect(privateText).not.toContain("Coach Ana");
    expect(privateText).toContain("Upper Body Push — FormFuel");
    expect(privateText).toContain("46 min · 12 sets");
  });
});

const COPY: ShareSvgCopy = {
  brand: "FORMFUEL",
  tagline: "Plans you can follow mid-set",
  progressTitle: "Training Progress",
  workoutComplete: "WORKOUT COMPLETE",
  questComplete: "QUEST COMPLETE",
  receiptTitle: "GYM RECEIPT",
  receiptCostLabel: "COST",
  receiptCostValue: "$0.00 (EARNED)",
  receiptBalanceLabel: "EXCUSES LEFT",
  receiptBalanceValue: "0",
  receiptThanks: "*** THANK YOU FOR SHOWING UP ***",
  receiptPrTag: "PR ★",
  durationLabel: "TIME",
  durationValue: "46 min",
  setsLabel: "SETS",
  setsValue: "12",
  setsShortValue: "12 sets",
  formatSetsCount: (count) => (count === 1 ? "1 set" : `${count} sets`),
  volumeLabel: "VOLUME",
  volumeValue: "3,900 kg",
  prsLabel: "NEW PRS",
  prsValue: "1",
  prsSummary: "1 new PR",
  workoutsLabel: "WORKOUTS",
  workoutsValue: "24",
  streakLabel: "STREAK",
  streakValue: "4 wks",
  bestStreakLabel: "BEST STREAK",
  bestStreakValue: "6 wks",
  levelLabel: "LVL 2",
  xpLabel: "+270 XP",
  rankLabel: "Consistency Champ",
  badges: ["Showed Up", "PR Unlocked", "On a Streak"],
  funEyebrow: "TODAY YOU MOVED",
  funHeadline: "3 compact cars",
  funSubline: "That's 3,900 kg lifted in 46 min",
  funFallbackHeadline: "12 solid sets",
  funFallbackSubline: "46 min of focused work",
  coachedBy: "Coached by Coach Ana",
  dateLabel: "Dec 31, 2026",
  musclesWorked: "MUSCLES WORKED",
  consistencyHeading: "WEEKLY CONSISTENCY",
  topPrsHeading: "TOP PERSONAL RECORDS",
};

describe("renderShareCardSvg", () => {
  it("renders valid SVG for every template and visual format", () => {
    const visualFormats = SHARE_FORMATS.filter((f) => f !== "text");
    for (const template of SHARE_TEMPLATES) {
      for (const format of visualFormats) {
        const svg = renderShareCardSvg(
          WORKOUT,
          {
            template,
            format,
            tone: "dark",
            showWeights: true,
            showExercises: true,
            showCoach: true,
          },
          COPY,
        );
        expect(svg.startsWith("<svg ")).toBe(true);
        expect(svg.endsWith("</svg>")).toBe(true);
        expect(svg).toContain("FORMFUEL");
      }
    }
  });

  it("renders transparent sticker in sticker, story, and post formats without a full-canvas background rect", () => {
    const stickerSvg = renderShareCardSvg(
      WORKOUT,
      {
        template: "sticker",
        format: "sticker",
        tone: "dark",
        showWeights: true,
        showExercises: true,
        showCoach: false,
      },
      COPY,
    );
    expect(stickerSvg).toContain('viewBox="0 0 1080 1080"');
    expect(stickerSvg).not.toContain('<rect width="1080" height="1080" fill="#0F1422"');

    const storyStickerSvg = renderShareCardSvg(
      WORKOUT,
      {
        template: "sticker",
        format: "story",
        tone: "dark",
        showWeights: true,
        showExercises: true,
        showCoach: false,
      },
      COPY,
    );
    expect(storyStickerSvg).toContain('viewBox="0 0 1080 1920"');
    expect(storyStickerSvg).not.toContain(COPY.tagline);

    const postStickerSvg = renderShareCardSvg(
      WORKOUT,
      {
        template: "sticker",
        format: "post",
        tone: "dark",
        showWeights: true,
        showExercises: true,
        showCoach: false,
      },
      COPY,
    );
    expect(postStickerSvg).toContain('viewBox="0 0 1080 1350"');
  });

  it("hides weights, exercises, and coach name when privacy toggles are off", () => {
    const svg = renderShareCardSvg(
      WORKOUT,
      {
        template: "receipt",
        format: "post",
        tone: "light",
        showWeights: false,
        showExercises: false,
        showCoach: false,
      },
      COPY,
    );
    expect(svg).not.toContain("3,900 kg");
    expect(svg).not.toContain("24 kg × 10");
    expect(svg).not.toContain("Overhead Press");
    expect(svg).not.toContain("Coach Ana");
  });

  it("escapes XML special characters in titles and exercises", () => {
    const svg = renderShareCardSvg(
      {
        ...WORKOUT,
        title: "Push & Pull <Day 1>",
        exercises: [{ name: "Biceps & Triceps", sets: 3, topSetLabel: "10 kg × 12" }],
      },
      {
        template: "muscle",
        format: "story",
        tone: "dark",
        showWeights: true,
        showExercises: true,
        showCoach: false,
      },
      COPY,
    );
    expect(svg).toContain("Push &amp; Pull &lt;Day 1&gt;");
    expect(svg).not.toContain("<Day 1>");
  });

  it("renders progress payloads across all templates", () => {
    for (const template of SHARE_TEMPLATES) {
      const svg = renderShareCardSvg(
        PROGRESS,
        {
          template,
          format: "square",
          tone: "dark",
          showWeights: true,
          showExercises: true,
          showCoach: true,
        },
        COPY,
      );
      expect(svg.startsWith("<svg ")).toBe(true);
      expect(svg.endsWith("</svg>")).toBe(true);
    }
  });

  it("uses the app's full anatomical muscle illustration with fibre texture and groove strokes", () => {
    const svg = renderShareCardSvg(
      WORKOUT,
      {
        template: "muscle",
        format: "post",
        tone: "dark",
        showWeights: true,
        showExercises: true,
        showCoach: false,
      },
      COPY,
    );
    expect(svg).toContain('id="share-fibre-0"');
    expect(svg).toContain('stroke-width="0.4"');
  });
});

describe("progressMuscles", () => {
  it("uses this week's muscle sets when present", () => {
    const result = progressMuscles(
      [
        { muscle: "chest", sets: 10 },
        { muscle: "quads", sets: 8 },
        { muscle: "notAMuscle", sets: 5 },
      ],
      [{ primaryMuscles: ["glutes"] }],
    );
    expect(result).toEqual({
      primaryMuscles: ["chest", "quads"],
      secondaryMuscles: [],
    });
  });

  it("falls back to all-time trained exercises when this week has no sets", () => {
    const result = progressMuscles(
      [],
      [
        { primaryMuscles: ["quads", "glutes"] },
        { primaryMuscles: ["quads"] },
        { primaryMuscles: ["chest"] },
      ],
    );
    expect(result.primaryMuscles[0]).toBe("quads");
    expect(result.primaryMuscles).toEqual(expect.arrayContaining(["quads", "glutes", "chest"]));
    expect(result.secondaryMuscles).toEqual([]);
  });
});
