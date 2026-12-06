import { describe, expect, it } from "vitest";
import { toStoredKg } from "./units";
import {
  E1RM_MAX_REPS,
  estimatedOneRepMax,
  newPersonalRecords,
  personalRecordsBySession,
  type RecordSet,
  sessionVolumeKg,
} from "./records";

const working = (loadKg: number, reps: number, exerciseId = "bench"): RecordSet => ({
  exerciseId,
  setType: "working",
  reps,
  loadKg,
});
const warmup = (loadKg: number, reps: number): RecordSet => ({
  ...working(loadKg, reps),
  setType: "warmup",
});
const drop = (loadKg: number, reps: number): RecordSet => ({
  ...working(loadKg, reps),
  setType: "drop",
});

const kinds = (session: RecordSet[], history: RecordSet[]) =>
  newPersonalRecords(session, history).map((pr) => `${pr.kind}:${pr.value}<-${pr.previous}`);

describe("sessionVolumeKg", () => {
  it("adds load x reps over working and drop sets, never warm-ups", () => {
    expect(sessionVolumeKg([warmup(40, 10), working(100, 5), working(100, 5), drop(70, 8)])).toBe(
      100 * 5 * 2 + 70 * 8,
    );
  });

  it("is zero for bodyweight sets and for no sets", () => {
    expect(sessionVolumeKg([working(0, 20)])).toBe(0);
    expect(sessionVolumeKg([])).toBe(0);
  });
});

describe("estimatedOneRepMax", () => {
  it("uses Epley for 1 to 12 reps", () => {
    expect(estimatedOneRepMax(100, 1)).toBeCloseTo(103.333, 3);
    expect(estimatedOneRepMax(100, 6)).toBe(120);
    expect(estimatedOneRepMax(90, 10)).toBe(120);
    expect(estimatedOneRepMax(60, E1RM_MAX_REPS)).toBe(84);
  });

  it("gives none past 12 reps, at 0 reps or without a load", () => {
    expect(estimatedOneRepMax(60, 13)).toBeNull();
    expect(estimatedOneRepMax(60, 0)).toBeNull();
    expect(estimatedOneRepMax(0, 10)).toBeNull();
  });
});

describe("newPersonalRecords", () => {
  it("finds a heavier load, a better e1RM and more reps at a load", () => {
    const history = [working(100, 5), working(80, 8)];
    expect(kinds([working(102.5, 5), working(80, 10)], history)).toEqual([
      "load:102.5<-100",
      `e1rm:${(102.5 * 35) / 30}<-${(100 * 35) / 30}`,
      "reps:10<-8",
    ]);
  });

  it("reports the set behind each PR", () => {
    const [pr] = newPersonalRecords([working(80, 10)], [working(80, 8)]).filter(
      (record) => record.kind === "reps",
    );
    expect(pr).toMatchObject({ exerciseId: "bench", loadKg: 80, reps: 10 });
  });

  it("treats a tie as no PR", () => {
    expect(kinds([working(100, 5)], [working(100, 5)])).toEqual([]);
    // Different sets, equal estimates: 90 x 10 and 100 x 6 both estimate 120 kg.
    expect(kinds([working(90, 10)], [working(100, 6)])).toEqual([]);
    // The same load in pounds, stored unrounded on the device and rounded by the server.
    const pounds = toStoredKg(225, "lb");
    expect(kinds([working(pounds, 5)], [working(Math.round(pounds * 1000) / 1000, 5)])).toEqual([]);
  });

  it("ignores warm-ups, in the session and in history", () => {
    expect(kinds([warmup(120, 5)], [working(100, 5)])).toEqual([]);
    expect(kinds([working(100, 5)], [working(90, 5), warmup(110, 5)])).toEqual([
      "load:100<-90",
      `e1rm:${(100 * 35) / 30}<-${(90 * 35) / 30}`,
      // 100 kg has no history, so no reps PR at it.
    ]);
  });

  it("ignores drop sets, in the session and in history", () => {
    expect(kinds([drop(60, 20)], [working(60, 8)])).toEqual([]);
    expect(kinds([working(60, 10)], [working(60, 8), drop(60, 15)])).toEqual([
      `e1rm:${(60 * 40) / 30}<-${(60 * 38) / 30}`,
      "reps:10<-8",
    ]);
  });

  it("caps the estimated 1RM at 12 reps", () => {
    // 13 reps at 80 kg would estimate 114.7 kg, above the 100 x 5 history, but doesn't count.
    expect(kinds([working(80, 13)], [working(100, 5), working(80, 12)])).toEqual(["reps:13<-12"]);
    // A history set past 12 reps doesn't set the bar either.
    expect(kinds([working(60, 12)], [working(60, 20), working(50, 12)])).toEqual(["e1rm:84<-70"]);
  });

  it("sets no PR for an exercise with no history", () => {
    expect(kinds([working(100, 5)], [working(100, 3, "squat")])).toEqual([]);
  });

  it("gives bodyweight sets reps PRs only", () => {
    expect(kinds([working(0, 15)], [working(0, 12)])).toEqual(["reps:15<-12"]);
    // Adding load after bodyweight only isn't a heavier load PR.
    expect(kinds([working(10, 8)], [working(0, 12)])).toEqual([]);
  });

  it("ties a pound load with its server-rounded copy for the estimated 1RM too", () => {
    for (let pounds = 5; pounds <= 600; pounds += 5) {
      const kg = toStoredKg(pounds, "lb");
      for (let reps = 1; reps <= 12; reps++) {
        expect(kinds([working(kg, reps)], [working(Math.round(kg * 1000) / 1000, reps)])).toEqual(
          [],
        );
      }
    }
  });

  it("gives one reps PR per load, from the best set", () => {
    const history = [working(60, 8), working(70, 6)];
    const records = newPersonalRecords(
      [working(60, 9), working(60, 10), working(70, 7)],
      history,
    ).filter((record) => record.kind === "reps");
    expect(records.map((record) => [record.loadKg, record.value])).toEqual([
      [60, 10],
      [70, 7],
    ]);
  });

  it("keeps exercises apart", () => {
    expect(
      newPersonalRecords(
        [working(100, 5, "squat")],
        [working(120, 5, "bench"), working(90, 5, "squat")],
      ).map((record) => `${record.exerciseId}:${record.kind}`),
    ).toEqual(["squat:load", "squat:e1rm"]);
  });

  it("excludes timed sets and non-strength categories from PRs and volume", () => {
    const timed = { ...working(0, 10, "plank"), durationSeconds: 60 };
    const cardio = { ...working(20, 15, "sled"), category: "cardio" };
    const stretch = { ...working(0, 12, "stretch"), category: "stretching" };
    expect(sessionVolumeKg([timed, cardio, stretch, working(50, 5, "row")])).toBe(250);
    expect(
      newPersonalRecords(
        [timed, cardio, stretch],
        [
          { ...working(0, 5, "plank"), durationSeconds: 30 },
          { ...working(10, 10, "sled"), category: "cardio" },
          { ...working(0, 8, "stretch"), category: "stretching" },
        ],
      ),
    ).toEqual([]);
  });
});

describe("personalRecordsBySession", () => {
  it("measures each session against everything before it", () => {
    const result = personalRecordsBySession(
      [{ sets: [working(100, 5)] }, { sets: [working(105, 5)] }, { sets: [working(102.5, 5)] }],
      [working(95, 5)],
    );
    expect(result.map((records) => records.map((record) => record.kind))).toEqual([
      ["load", "e1rm"],
      ["load", "e1rm"],
      [],
    ]);
  });

  it("gives the first session of an exercise no PRs", () => {
    expect(personalRecordsBySession([{ sets: [working(100, 5)] }])).toEqual([[]]);
  });
});
