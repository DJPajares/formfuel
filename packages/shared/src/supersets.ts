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
