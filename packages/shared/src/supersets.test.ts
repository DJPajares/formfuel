import { describe, expect, it } from "vitest";
import {
  applySupersetScheme,
  countSupersets,
  freeSupersetGroup,
  sharedSupersetScheme,
  splitSupersetQuery,
  isLinkedToNext,
  moveExerciseTo,
  normalizeSupersetGroups,
  setSupersetLink,
  stepExercise,
  supersetRangeOf,
  supersetRounds,
  supersetSlotsOf,
} from "./supersets";

type Item = { id: string; supersetGroup: number | null };

function items(layout: string): Item[] {
  // "a1 b1 c- d2 e2": letter = id, number = group, "-" = none.
  return layout.split(" ").map((token) => ({
    id: token[0]!,
    supersetGroup: token[1] === "-" ? null : Number(token.slice(1)),
  }));
}

function spec(list: readonly Item[]): string {
  return list.map((i) => `${i.id}${i.supersetGroup ?? "-"}`).join(" ");
}

describe("normalizeSupersetGroups", () => {
  it("numbers adjacent runs in order and drops single-member groups", () => {
    expect(spec(normalizeSupersetGroups(items("a7 b7 c- d3 e9 f9 f9")))).toBe(
      "a1 b1 c- d- e2 f2 f2",
    );
  });

  it("splits non-adjacent exercises that share a number", () => {
    expect(spec(normalizeSupersetGroups(items("a1 b1 c- d1 e1")))).toBe("a1 b1 c- d2 e2");
  });

  it("keeps two neighbouring supersets apart", () => {
    expect(spec(normalizeSupersetGroups(items("a4 b4 c5 d5")))).toBe("a1 b1 c2 d2");
  });

  it("returns the same objects when nothing changes", () => {
    const list = items("a1 b1 c-");
    const next = normalizeSupersetGroups(list);
    expect(next[0]).toBe(list[0]);
    expect(next[2]).toBe(list[2]);
  });
});

describe("setSupersetLink", () => {
  it("links two single exercises into a superset", () => {
    const next = setSupersetLink(items("a- b- c-"), 0, true);
    expect(spec(next)).toBe("a1 b1 c-");
    expect(isLinkedToNext(next, 0)).toBe(true);
    expect(isLinkedToNext(next, 1)).toBe(false);
  });

  it("extends a superset with the next exercise, and merges two supersets", () => {
    expect(spec(setSupersetLink(items("a1 b1 c-"), 1, true))).toBe("a1 b1 c1");
    expect(spec(setSupersetLink(items("a1 b1 c2 d2"), 1, true))).toBe("a1 b1 c1 d1");
  });

  it("unlinks by splitting the superset at that point", () => {
    expect(spec(setSupersetLink(items("a1 b1 c1 d1"), 1, false))).toBe("a1 b1 c2 d2");
    expect(spec(setSupersetLink(items("a1 b1 c1"), 0, false))).toBe("a- b1 c1");
    expect(spec(setSupersetLink(items("a1 b1"), 0, false))).toBe("a- b-");
  });

  it("ignores the last exercise and out-of-range indices", () => {
    expect(spec(setSupersetLink(items("a- b-"), 1, true))).toBe("a- b-");
    expect(spec(setSupersetLink(items("a- b-"), -1, true))).toBe("a- b-");
  });
});

describe("stepExercise", () => {
  it("swaps inside a superset", () => {
    expect(spec(stepExercise(items("a1 b1 c1"), 0, 1))).toBe("b1 a1 c1");
  });

  it("leaves the superset in place when stepping out of its edge", () => {
    expect(spec(stepExercise(items("a1 b1 c1 d-"), 2, 1))).toBe("a1 b1 c- d-");
    expect(spec(stepExercise(items("a- b1 c1"), 1, -1))).toBe("a- b- c-");
  });

  it("steps a single exercise over a whole superset, never splitting it", () => {
    expect(spec(stepExercise(items("a- b1 c1 d-"), 0, 1))).toBe("b1 c1 a- d-");
    expect(spec(stepExercise(items("a- b1 c1 d-"), 3, -1))).toBe("a- d- b1 c1");
  });

  it("swaps two single exercises and ignores moves past the ends", () => {
    expect(spec(stepExercise(items("a- b-"), 0, 1))).toBe("b- a-");
    expect(spec(stepExercise(items("a- b-"), 0, -1))).toBe("a- b-");
  });
});

describe("moveExerciseTo", () => {
  it("joins a superset when dropped between two of its members", () => {
    expect(spec(moveExerciseTo(items("a- b1 c1"), 0, 1))).toBe("b1 a1 c1");
  });

  it("stays in its superset when reordered within it", () => {
    expect(spec(moveExerciseTo(items("a1 b1 c1 d-"), 0, 2))).toBe("b1 c1 a1 d-");
  });

  it("leaves its superset when dropped elsewhere", () => {
    expect(spec(moveExerciseTo(items("a1 b1 c1 d- e-"), 0, 4))).toBe("b1 c1 d- e- a-");
    expect(spec(moveExerciseTo(items("a1 b1 c-"), 0, 2))).toBe("b- c- a-");
  });
});

describe("countSupersets", () => {
  it("counts runs of two or more adjacent exercises in a group", () => {
    expect(countSupersets(items("a1 b1 c- d2 e2 f2"))).toBe(2);
  });
  it("ignores a group of one and splits non-adjacent members", () => {
    expect(countSupersets(items("a1 b- c1"))).toBe(0);
    expect(countSupersets(items("a1 b1 c- d1 e1"))).toBe(2);
  });
  it("is zero for a day without supersets", () => {
    expect(countSupersets([])).toBe(0);
  });
});

describe("supersetSlotsOf", () => {
  it("letters supersets in order and tags their members", () => {
    expect(supersetSlotsOf(items("a1 b1 c- d2 e2 f2"))).toEqual([
      { first: true, letter: "A", tag: "A1" },
      { first: false, letter: "A", tag: "A2" },
      null,
      { first: true, letter: "B", tag: "B1" },
      { first: false, letter: "B", tag: "B2" },
      { first: false, letter: "B", tag: "B3" },
    ]);
  });
});

describe("supersetRangeOf", () => {
  it("finds the run around an exercise", () => {
    const list = items("a- b1 c1 d1 e-");
    expect(supersetRangeOf(list, 2)).toEqual({ start: 1, end: 3 });
    expect(supersetRangeOf(list, 1)).toEqual({ start: 1, end: 3 });
    expect(supersetRangeOf(list, 0)).toBeNull();
  });

  it("treats a lone grouped exercise as no superset", () => {
    expect(supersetRangeOf(items("a1 b- c2 d2"), 0)).toBeNull();
  });
});

describe("supersetRounds", () => {
  it("starts at the first round with a set left", () => {
    expect(
      supersetRounds([
        [true, false, false],
        [true, false, false],
      ]),
    ).toEqual({ count: 3, current: 1, complete: [true, false, false] });
  });

  it("stays on a round until every member has done its set", () => {
    expect(
      supersetRounds([
        [true, true, false],
        [true, false, false],
      ]).current,
    ).toBe(1);
  });

  it("counts the longest member, and shorter members have no set in later rounds", () => {
    expect(
      supersetRounds([
        [true, true, true, false],
        [true, true, true],
      ]),
    ).toEqual({ count: 4, current: 3, complete: [true, true, true, false] });
  });

  it("has no current round once everything is done", () => {
    expect(supersetRounds([[true], [true]]).current).toBeNull();
  });
});

const sets = (count: number, repMin: number, repMax: number) =>
  Array.from({ length: count }, () => ({ repMin, repMax }));

describe("sharedSupersetScheme", () => {
  it("gives the rounds and reps every member shares", () => {
    expect(sharedSupersetScheme([{ sets: sets(3, 8, 10) }, { sets: sets(3, 8, 10) }])).toEqual({
      rounds: 3,
      repMin: 8,
      repMax: 10,
    });
  });

  it("is null when set counts or reps differ, or there are no sets", () => {
    expect(sharedSupersetScheme([{ sets: sets(3, 8, 10) }, { sets: sets(4, 8, 10) }])).toBeNull();
    expect(sharedSupersetScheme([{ sets: sets(3, 8, 10) }, { sets: sets(3, 6, 8) }])).toBeNull();
    expect(sharedSupersetScheme([{ sets: [] }])).toBeNull();
  });

  it("compares rounds only for timed sets", () => {
    const plank = Array.from({ length: 3 }, () => ({
      repMin: 0,
      repMax: 0,
      targetDurationSeconds: 45,
    }));
    expect(sharedSupersetScheme([{ sets: plank }, { sets: sets(3, 8, 10) }])).toEqual({
      rounds: 3,
      repMin: 8,
      repMax: 10,
    });
    expect(sharedSupersetScheme([{ sets: plank }, { sets: sets(2, 8, 10) }])).toBeNull();
  });
});

describe("applySupersetScheme", () => {
  let n = 0;
  const id = () => `new${++n}`;
  type S = { id: string; repMin: number; repMax: number; load: number | null };
  const template: Omit<S, "id"> = { repMin: 8, repMax: 12, load: null };

  it("keeps each set's own fields, sets the reps and adds copies of the last set", () => {
    const next = applySupersetScheme<S>(
      [{ id: "a", repMin: 5, repMax: 5, load: 60 }],
      { rounds: 3, repMin: 8, repMax: 10 },
      template,
      id,
    );
    expect(next.map((s) => [s.repMin, s.repMax, s.load])).toEqual([
      [8, 10, 60],
      [8, 10, 60],
      [8, 10, 60],
    ]);
    expect(next[0]!.id).toBe("a");
    expect(new Set(next.map((s) => s.id)).size).toBe(3);
  });

  it("keeps a timed set's own reps and time", () => {
    const timed = [{ id: "t", repMin: 0, repMax: 0, load: null, targetDurationSeconds: 45 }];
    const next = applySupersetScheme(timed, { rounds: 2, repMin: 8, repMax: 10 }, timed[0]!, id);
    expect(next.map((s) => [s.repMin, s.targetDurationSeconds])).toEqual([
      [0, 45],
      [0, 45],
    ]);
  });

  it("drops sets past the rounds and starts from the template when empty", () => {
    const three: S[] = [1, 2, 3].map((i) => ({ id: `s${i}`, repMin: 8, repMax: 8, load: i }));
    expect(
      applySupersetScheme(three, { rounds: 2, repMin: 6, repMax: 6 }, template, id).map(
        (s) => s.id,
      ),
    ).toEqual(["s1", "s2"]);
    expect(
      applySupersetScheme<S>([], { rounds: 2, repMin: 6, repMax: 6 }, template, id).map(
        (s) => s.load,
      ),
    ).toEqual([null, null]);
  });
});

describe("freeSupersetGroup", () => {
  it("is one above the highest group in use", () => {
    expect(freeSupersetGroup(items("a1 b1 c- d2 e2"))).toBe(3);
    expect(freeSupersetGroup([])).toBe(1);
  });
});

describe("splitSupersetQuery", () => {
  it("splits 2 to 4 names on +", () => {
    expect(splitSupersetQuery("incline press + push-up")).toEqual(["incline press", "push-up"]);
    expect(splitSupersetQuery("a+b+c")).toEqual(["a", "b", "c"]);
  });

  it("is null for one name, empty parts only, or too many", () => {
    expect(splitSupersetQuery("bench press")).toBeNull();
    expect(splitSupersetQuery("bench +")).toBeNull();
    expect(splitSupersetQuery("a + b + c + d + e")).toBeNull();
  });
});
