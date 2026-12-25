import { describe, expect, it } from "vitest";
import { muscleMapFibres, muscleMapPaths } from "./muscle-map";

const shapes = (d: string) => d.split("M").length - 1;

describe("muscleMapPaths", () => {
  it("moves every muscle to its color and loses none", () => {
    const none = muscleMapPaths([], []);
    const some = muscleMapPaths(["chest"], ["triceps"]);
    // Both halves of the body: one chest shape in front, two triceps shapes behind.
    expect(shapes(some.primary)).toBe(2);
    expect(shapes(some.secondary)).toBe(4);
    expect(shapes(some.idle)).toBe(shapes(none.idle) - 6);
    expect(some.body).toBe(none.body);
  });

  it("counts a muscle listed as both as primary", () => {
    const both = muscleMapPaths(["chest"], ["chest"]);
    expect(both.secondary).toBe("");
    expect(shapes(both.primary)).toBe(2);
  });

  it("mirrors the left half around the figure's middle", () => {
    // The chest starts one unit from the front figure's middle, at x 130.
    expect(muscleMapPaths(["chest"], []).primary).toMatch(/^M131 48\.5 .*M129 48\.5 /);
  });
});

describe("muscleMapFibres", () => {
  it("gives every muscle shape its lines on both sides, clipped to that shape", () => {
    const fibres = muscleMapFibres();
    const { idle } = muscleMapPaths([], []);
    expect(fibres.map(({ clip }) => clip).join("")).toBe(idle);
    for (const { dark, light } of fibres) {
      expect(dark.match(/M/g)!.length % 2).toBe(0);
      expect(dark + light).toMatch(/^[MQ\d .-]+$/);
    }
  });
});
