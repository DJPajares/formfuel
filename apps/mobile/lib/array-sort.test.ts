import { expect, it } from "vitest";

it("adds toSorted where the engine lacks it, without changing the original", async () => {
  Reflect.deleteProperty(Array.prototype, "toSorted");
  expect("toSorted" in []).toBe(false);
  await import("./array-sort");
  const numbers = [3, 1, 2];
  expect(numbers.toSorted((a, b) => a - b)).toEqual([1, 2, 3]);
  expect(numbers).toEqual([3, 1, 2]);
  expect(Object.keys(Array.prototype)).toEqual([]);
});
