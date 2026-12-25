import { describe, expect, it } from "vitest";
import { closeMatch, matchSuperset, nameFromQuery, searchExercises } from "./exercise-search";
import {
  createExerciseDraft,
  type ExerciseOption,
  insertExercises,
  insertSuperset,
  joinSuperset,
  linkExercise,
  moveExercise,
  newExerciseEntry,
  nextDropSet,
  nextSameSet,
  parseRepRange,
  patchWorkingSets,
  type PlanExerciseDraft,
  presetsShown,
  removeExercise,
  replaceExercise,
  restModeOf,
  restoreExercise,
  splitSuperset,
  switchTrackingMode,
  toDaySavePayload,
  trackingModeOfDraft,
  typedRepRange,
  withWarmup,
  muscleSetsOf,
  type PlanDayDraft,
  type PlanDraft,
  restoreDay,
  trainingWeekdaysOf,
  withTrainingWeekdays,
  withWeeklyTarget,
} from "./plan-draft";
import { parseQuickAdd } from "./plan-insights";

const option = (name: string, extra: Partial<ExerciseOption> = {}): ExerciseOption => ({
  id: name,
  name,
  primaryMuscles: ["chest"],
  secondaryMuscles: [],
  equipment: "barbell",
  category: "strength",
  imagePath: null,
  videoUrl: null,
  animationClip: null,
  defaultCues: [],
  ...extra,
});
const lift = (name: string) => createExerciseDraft(option(name));
const stretch = (name: string) => createExerciseDraft(option(name, { category: "stretching" }));
const names = (list: readonly PlanExerciseDraft[]) => list.map((ex) => ex.exercise.name).join(" ");
const groups = (list: readonly PlanExerciseDraft[]) => list.map((ex) => ex.supersetGroup);

describe("a workout's exercises", () => {
  it("adds each to its own section", () => {
    const list = insertExercises([lift("Squat"), stretch("Reach")], [lift("Press")]);
    expect(names(list)).toBe("Squat Press Reach");
  });

  it("takes the sets typed with the name", () => {
    const { sets, trackingMode } = newExerciseEntry(option("Row"), parseQuickAdd("row 4x6-8 rir2"));
    expect(sets).toHaveLength(4);
    expect(sets[0]).toMatchObject({ repMin: 6, repMax: 8, targetRir: 2 });
    expect(trackingMode).toBe("reps_load");
  });

  it("adds a superset with shared rounds, reps and rest, and lets another join", () => {
    const setup = { rounds: 4, repMin: 10, repMax: 12, restSeconds: 60 };
    const list = insertSuperset([lift("Squat")], [lift("Fly"), lift("Dip")], setup);
    expect(groups(list)).toEqual([null, 1, 1]);
    const joined = joinSuperset(list, list[1]!.id, [lift("Curl")]);
    expect(names(joined)).toBe("Squat Fly Dip Curl");
    expect(groups(joined)).toEqual([null, 1, 1, 1]);
    expect(joined[3]).toMatchObject({ restSeconds: 60 });
    expect(joined[3]!.sets).toHaveLength(4);
    expect(joined.map((_, i) => restModeOf(joined, i))).toEqual(["set", "none", "none", "round"]);
    expect(groups(splitSuperset(joined, list[1]!.id))).toEqual([null, null, null, null]);
  });

  it("moves, links, removes and puts back", () => {
    const list = [lift("A"), lift("B"), lift("C")];
    expect(names(moveExercise(list, list[2]!.id, -1))).toBe("A C B");
    const linked = linkExercise(list, list[0]!.id, true);
    expect(groups(linked)).toEqual([1, 1, null]);
    // One left of a superset is no superset.
    const removed = removeExercise(linked, list[1]!.id);
    expect(groups(removed)).toEqual([null, null]);
    const restored = restoreExercise(removed, linked, list[1]!.id);
    expect(names(restored)).toBe("A B C");
    expect(groups(restored)).toEqual([1, 1, null]);
    expect(names(restoreExercise(restored, linked, list[1]!.id))).toBe("A B C");
  });

  it("puts an exercise back without splitting a superset made since", () => {
    const list = [lift("A"), lift("X"), lift("B"), lift("C")];
    const removed = removeExercise(list, list[1]!.id);
    const restored = restoreExercise(linkExercise(removed, list[0]!.id, true), list, list[1]!.id);
    expect(names(restored)).toBe("A B X C");
    expect(groups(restored)).toEqual([1, 1, null, null]);
  });

  it("puts an exercise back in its own superset, not the next one", () => {
    const list = [lift("A"), lift("B"), lift("C"), lift("D")];
    const two = linkExercise(linkExercise(list, list[0]!.id, true), list[2]!.id, true);
    expect(groups(two)).toEqual([1, 1, 2, 2]);
    const restored = restoreExercise(removeExercise(two, list[1]!.id), two, list[1]!.id);
    expect(names(restored)).toBe("A B C D");
    expect(groups(restored)).toEqual([1, 1, 2, 2]);
  });

  it("moves an exercise to the section it is given", () => {
    const list = [lift("A"), lift("B"), stretch("S")];
    expect(names(replaceExercise(list, { ...list[0]!, section: "cooldown" }))).toBe("B S A");
    expect(names(replaceExercise(list, { ...list[0]!, restSeconds: 30 }))).toBe("A B S");
  });
});

describe("an exercise's sets", () => {
  it("fits its sets to how it is tracked", () => {
    const loaded = patchWorkingSets(lift("A"), { targetLoadKg: 60, targetRir: 1 });
    const timed = switchTrackingMode(loaded, "duration");
    expect(timed.sets[0]).toMatchObject({ repMax: 0, targetLoadKg: null, targetRir: null });
    expect(timed.sets[0]!.targetDurationSeconds).toBeGreaterThan(0);
    const reps = switchTrackingMode(timed, "reps");
    expect(trackingModeOfDraft(reps)).toBe("reps");
    expect(reps.sets[0]).toMatchObject({ repMin: 10, repMax: 12, targetDurationSeconds: null });
    expect(switchTrackingMode(loaded, "reps_load")).toBe(loaded);
  });

  it("adds a copy, a warm-up and a drop set", () => {
    const item = patchWorkingSets(lift("A"), { repMin: 5, repMax: 5, targetLoadKg: 80 });
    expect(nextSameSet(item)).toMatchObject({ setType: "working", repMax: 5, targetLoadKg: 80 });
    expect(nextDropSet(item)).toMatchObject({ setType: "drop", repMin: 5, repMax: 9 });
    const warm = withWarmup({ ...item, sets: withWarmup(item).sets });
    expect(warm.sets.map((s) => s.setType)).toEqual([
      "warmup",
      "warmup",
      "working",
      "working",
      "working",
    ]);
    expect(warm.sets[1]).toBe(warm.set);
  });

  it("changes and reads the working sets only", () => {
    const item = { ...lift("A"), sets: withWarmup(lift("A")).sets };
    const changed = patchWorkingSets(item, { repMin: 6, repMax: 8, targetRir: 0 });
    expect(changed.sets[0]!.repMin).toBe(item.sets[0]!.repMin);
    expect(presetsShown(changed)).toMatchObject({ reps: [6, 8], rir: 0 });
  });

  it("reads typed rep ranges", () => {
    expect(parseRepRange("8 - 10")).toEqual({ repMin: 8, repMax: 10 });
    expect(parseRepRange("8")).toEqual({ repMin: 8, repMax: 8 });
    expect(parseRepRange("x")).toBeNull();
    // On the way to "10-12".
    expect(typedRepRange("10-1")).toBeNull();
  });

  it("saves only values the API takes", () => {
    const item = patchWorkingSets(lift("A"), { repMin: 9, repMax: 700, targetRir: 40 });
    const day = { clientId: "d", title: " Leg day ", description: " ", exercises: [item] };
    const saved = toDaySavePayload(day);
    expect(saved).toMatchObject({ title: "Leg day", description: null });
    expect(saved.exercises[0]!.sets[0]).toMatchObject({ repMin: 9, repMax: 500, targetRir: 10 });
  });
});

describe("finding exercises", () => {
  const labels = { muscle: (id: string) => id, equipment: (id: string) => id };
  const library = [option("Incline Press"), option("Press"), option("Row", { equipment: "cable" })];

  it("ranks names that start with the query first, and matches equipment", () => {
    expect(searchExercises(library, "press", labels).map((ex) => ex.name)).toEqual([
      "Press",
      "Incline Press",
    ]);
    expect(searchExercises(library, "cable", labels).map((ex) => ex.name)).toEqual(["Row"]);
  });

  it("matches a typed superset, each exercise once", () => {
    expect(matchSuperset(library, "press", labels)).toBeNull();
    const matched = matchSuperset(library, "press + press + row", labels)?.exercises?.map(
      (ex) => ex.name,
    );
    expect(matched).toHaveLength(3);
    expect(new Set(matched).size).toBe(3);
    expect(matchSuperset(library, "row + nothing", labels)).toEqual({
      exercises: null,
      missing: "nothing",
    });
  });

  it("names a new one, and finds one close to it", () => {
    expect(nameFromQuery("half-kneeling press")).toBe("Half-kneeling Press");
    expect(closeMatch("incline press (dumbbell)", library)?.name).toBe("Incline Press");
    expect(closeMatch("curl", library)).toBeNull();
  });
});

const day = (title: string): PlanDayDraft => ({
  clientId: title,
  title,
  description: "",
  exercises: [lift("Press")],
});

describe("a plan", () => {
  const plan: PlanDraft = {
    id: "p",
    title: "Plan",
    description: "",
    weeklyTarget: null,
    updatedAt: "",
    days: [day("A"), day("B")],
  };

  it("keeps the picked days only while they match how often it is done", () => {
    expect(trainingWeekdaysOf(plan)).toHaveLength(2);
    const picked = withTrainingWeekdays(withWeeklyTarget(plan, 2), [2, 5]);
    expect(trainingWeekdaysOf(picked)).toEqual([2, 5]);
    expect(trainingWeekdaysOf(withWeeklyTarget(picked, 3))).toHaveLength(3);
    expect(withWeeklyTarget(picked, null).block?.suggestedWeekdays).toEqual([]);
  });

  it("keeps a flexible week valid", () => {
    const flexible: PlanDraft = {
      ...plan,
      weeklyTarget: 3,
      block: { frequency: "flexible", weeklyTargetMax: 4, suggestedWeekdays: [] },
    };
    expect(withWeeklyTarget(flexible, 5).block).toMatchObject({ weeklyTargetMax: 6 });
    expect(withWeeklyTarget(flexible, 7).block).toMatchObject({ frequency: "strict" });
  });

  it("counts hard sets for the week it is done", () => {
    const once = muscleSetsOf(plan).chest!;
    expect(once).toBeGreaterThan(0);
    expect(muscleSetsOf({ ...plan, weeklyTarget: 4 }).chest).toBe(once * 2);
  });

  it("puts a removed workout back once", () => {
    const removed = { ...plan, days: [plan.days[1]!] };
    const restored = restoreDay(removed, plan.days[0]!, 0);
    expect(restored.days.map(({ title }) => title)).toEqual(["A", "B"]);
    expect(restoreDay(restored, plan.days[0]!, 0)).toBe(restored);
  });
});
