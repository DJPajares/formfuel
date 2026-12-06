/**
 * Superset grouping rules for a plan day (PRD §5, §6). Exercises that share a `supersetGroup`
 * and sit next to each other form one superset, done back to back with rest after the round.
 * Pure functions: no framework or database imports.
 */

export interface SupersetMember {
  supersetGroup: number | null;
}

/**
 * Renumbers groups so each superset is a run of adjacent exercises numbered 1, 2, ... in order.
 * A run of one exercise is not a superset, so it becomes null. Non-adjacent exercises that share
 * a number are split into separate runs.
 */
export function normalizeSupersetGroups<T extends SupersetMember>(items: readonly T[]): T[] {
  const groups = items.map((item) => item.supersetGroup);
  const next: (number | null)[] = Array.from({ length: items.length }, () => null);
  let counter = 0;
  let index = 0;
  while (index < groups.length) {
    const group = groups[index];
    let end = index + 1;
    if (group !== null && group !== undefined) {
      while (end < groups.length && groups[end] === group) end++;
      if (end - index > 1) {
        counter++;
        for (let i = index; i < end; i++) next[i] = counter;
      }
    }
    index = end;
  }
  return items.map((item, i) =>
    item.supersetGroup === next[i] ? item : { ...item, supersetGroup: next[i] ?? null },
  );
}

/** True when the exercise at `index` and the one after it are in the same superset. */
export function isLinkedToNext(items: readonly SupersetMember[], index: number): boolean {
  const group = items[index]?.supersetGroup ?? null;
  return group !== null && items[index + 1]?.supersetGroup === group;
}

/**
 * Links or unlinks the exercise at `index` with the one after it. Linking joins the two
 * supersets (or single exercises) into one; unlinking splits the superset between them.
 */
export function setSupersetLink<T extends SupersetMember>(
  items: readonly T[],
  index: number,
  linked: boolean,
): T[] {
  if (index < 0 || index >= items.length - 1) return normalizeSupersetGroups(items);
  if (isLinkedToNext(items, index) === linked) return normalizeSupersetGroups(items);

  const unused = Math.max(0, ...items.map((item) => item.supersetGroup ?? 0)) + 1;
  if (linked) {
    // Give both sides one group number, so the two runs merge.
    const left = items[index]?.supersetGroup ?? null;
    const right = items[index + 1]?.supersetGroup ?? null;
    const target = left ?? right ?? unused;
    return normalizeSupersetGroups(
      items.map((item, i) => {
        const inLeftRun = i <= index && left !== null && item.supersetGroup === left;
        const inRightRun = i > index && right !== null && item.supersetGroup === right;
        return i === index || i === index + 1 || inLeftRun || inRightRun
          ? { ...item, supersetGroup: target }
          : item;
      }),
    );
  }

  // Unlink: everything after `index` in this run moves to a fresh group number.
  const group = items[index]?.supersetGroup ?? null;
  let inRun = true;
  return normalizeSupersetGroups(
    items.map((item, i) => {
      if (i <= index) return item;
      if (inRun && item.supersetGroup === group) return { ...item, supersetGroup: unused };
      inRun = false;
      return item;
    }),
  );
}

/** The index range [start, end] of the superset (or single exercise) that contains `index`. */
function runAt(items: readonly SupersetMember[], index: number): [number, number] {
  const group = items[index]?.supersetGroup ?? null;
  if (group === null) return [index, index];
  let start = index;
  let end = index;
  while (start > 0 && items[start - 1]?.supersetGroup === group) start--;
  while (end < items.length - 1 && items[end + 1]?.supersetGroup === group) end++;
  return [start, end];
}

/**
 * Moves the exercise at `index` one step up (-1) or down (+1), the button and keyboard
 * alternative to drag (PRD §6.1). Inside a superset it swaps with its neighbour. At the edge of
 * its superset, a step outward takes it out of the superset without moving it. A single exercise
 * steps over a whole neighbouring superset, so a move never splits one.
 */
export function stepExercise<T extends SupersetMember>(
  items: readonly T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const item = items[index];
  const neighbourIndex = index + direction;
  if (!item || neighbourIndex < 0 || neighbourIndex >= items.length) {
    return normalizeSupersetGroups(items);
  }
  const group = item.supersetGroup;
  const neighbour = items[neighbourIndex];

  if (group !== null) {
    if (neighbour?.supersetGroup === group) {
      const next = [...items];
      next[index] = neighbour;
      next[neighbourIndex] = item;
      return normalizeSupersetGroups(next);
    }
    // Leaving the superset: same position, no group.
    const next = [...items];
    next[index] = { ...item, supersetGroup: null };
    return normalizeSupersetGroups(next);
  }

  const [start, end] = runAt(items, neighbourIndex);
  const target = direction === 1 ? end : start;
  const next = [...items];
  next.splice(index, 1);
  next.splice(target, 0, item);
  return normalizeSupersetGroups(next);
}

/**
 * Moves the exercise at `from` to `to` (drag and drop). Dropped between two members of one
 * superset, it joins that superset; dropped next to its own superset, it stays in it; anywhere
 * else, it leaves its superset.
 */
export function moveExerciseTo<T extends SupersetMember>(
  items: readonly T[],
  from: number,
  to: number,
): T[] {
  const item = items[from];
  if (!item || to < 0 || to >= items.length || from === to) return normalizeSupersetGroups(items);
  const rest = items.filter((_, i) => i !== from);
  const before = rest[to - 1]?.supersetGroup ?? null;
  const after = rest[to]?.supersetGroup ?? null;
  const own = item.supersetGroup;
  let supersetGroup: number | null = null;
  if (before !== null && before === after) supersetGroup = before;
  else if (own !== null && (before === own || after === own)) supersetGroup = own;
  rest.splice(to, 0, item.supersetGroup === supersetGroup ? item : { ...item, supersetGroup });
  return normalizeSupersetGroups(rest);
}

/** How many supersets a day has: runs of two or more adjacent exercises in the same group. */
export function countSupersets(items: readonly SupersetMember[]): number {
  return new Set(
    normalizeSupersetGroups(items)
      .map((item) => item.supersetGroup)
      .filter((group) => group !== null && group !== undefined),
  ).size;
}

/** Superset A, B, C... in day order, so coaches and clients can refer to them. */
function supersetLetter(ordinal: number): string {
  const letter = String.fromCharCode(65 + (ordinal % 26));
  return ordinal < 26 ? letter : `${letter}${Math.floor(ordinal / 26) + 1}`;
}

/**
 * For each exercise in a superset: its superset letter, its tag within it (A1, A2...) and whether
 * it starts the superset. Null for an exercise that is not in a superset.
 */
export function supersetSlotsOf(items: readonly SupersetMember[]) {
  let ordinal = -1;
  let position = 0;
  return items.map((item, index) => {
    if (item.supersetGroup === null) return null;
    const first = items[index - 1]?.supersetGroup !== item.supersetGroup;
    if (first) {
      ordinal++;
      position = 0;
    }
    position++;
    const letter = supersetLetter(ordinal);
    return { first, letter, tag: `${letter}${position}` };
  });
}

/**
 * The superset the exercise at `index` belongs to, as indexes `start` to `end` (inclusive), or
 * null when it is not in one.
 */
export function supersetRangeOf(
  items: readonly SupersetMember[],
  index: number,
): { start: number; end: number } | null {
  const group = items[index]?.supersetGroup ?? null;
  if (group === null) return null;
  let start = index;
  while (start > 0 && items[start - 1]!.supersetGroup === group) start--;
  let end = index;
  while (end < items.length - 1 && items[end + 1]!.supersetGroup === group) end++;
  return end > start ? { start, end } : null;
}

/**
 * Rounds of a superset in live mode (PRD §9.1): round N is each member's Nth set, done back to
 * back. `done` lists, per member, whether each of its sets is logged. The current round is the
 * earliest one with a set left (null once every set is done); members with fewer sets simply
 * have none in the later rounds.
 */
export function supersetRounds(done: readonly (readonly boolean[])[]): {
  count: number;
  current: number | null;
  complete: boolean[];
} {
  const count = Math.max(0, ...done.map((sets) => sets.length));
  const complete = Array.from({ length: count }, (_, round) =>
    done.every((sets) => round >= sets.length || sets[round] === true),
  );
  const firstOpen = complete.indexOf(false);
  return { count, current: firstOpen >= 0 ? firstOpen : null, complete };
}

/** The sets a superset shares when built in one step: rounds, one rep range, rest per round. */
export interface SupersetScheme {
  rounds: number;
  repMin: number;
  repMax: number;
}

interface SchemeSet {
  repMin: number;
  repMax: number;
  /** A timed set (a plank, a cardio block) has no reps to share. */
  targetDurationSeconds?: number | null | undefined;
}

const isTimed = (set: SchemeSet) =>
  set.targetDurationSeconds !== null && set.targetDurationSeconds !== undefined;

/**
 * The sets every member of a superset shares, or null when they differ: the same number of sets
 * (rounds) and one rep range for all of them. Timed sets share rounds only. Loads and set types
 * stay each exercise's own.
 */
export function sharedSupersetScheme(
  members: readonly { sets: readonly SchemeSet[] }[],
): SupersetScheme | null {
  const rounds = members[0]?.sets.length ?? 0;
  if (rounds === 0) return null;
  const reference = members.flatMap((member) => member.sets).find((set) => !isTimed(set));
  const same = members.every(
    (member) =>
      member.sets.length === rounds &&
      member.sets.every(
        (set) =>
          isTimed(set) || (set.repMin === reference?.repMin && set.repMax === reference?.repMax),
      ),
  );
  if (!same) return null;
  return { rounds, repMin: reference?.repMin ?? 8, repMax: reference?.repMax ?? 12 };
}

/**
 * The member's sets reshaped to the shared scheme: `rounds` sets, each with the shared reps (timed
 * sets keep theirs). Sets it already has keep their type, load, effort and time; new ones copy its
 * last set (or `template` when it has none).
 */
export function applySupersetScheme<S extends SchemeSet & { id: string }>(
  sets: readonly S[],
  scheme: SupersetScheme,
  template: Omit<S, "id">,
  createId: () => string,
): S[] {
  const rounds = Math.max(1, Math.min(20, Math.trunc(scheme.rounds)));
  return Array.from({ length: rounds }, (_, index) => {
    const own = sets[index];
    const base = own ?? { ...(sets.at(-1) ?? template), id: createId() };
    if (isTimed(base)) return base as S;
    return { ...base, repMin: scheme.repMin, repMax: scheme.repMax } as S;
  });
}

/** An unused superset group number, for a superset made in one step. */
export function freeSupersetGroup(items: readonly SupersetMember[]): number {
  return Math.max(0, ...items.map((item) => item.supersetGroup ?? 0)) + 1;
}

/**
 * Splits a typed superset into its exercises: "incline press + push-up" gives two names. Null
 * unless there are 2 to `max` non-empty names.
 */
export function splitSupersetQuery(query: string, max = 4): string[] | null {
  if (!query.includes("+")) return null;
  const names = query
    .split("+")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
  return names.length >= 2 && names.length <= max ? names : null;
}
