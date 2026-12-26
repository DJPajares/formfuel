import { describe, expect, it } from "vitest";
import { muscleMapFibres, muscleMapPaths, muscleMapSideBox } from "./muscle-map";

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

  it("draws one side alone", () => {
    const [front, back] = (["front", "back"] as const).map((s) =>
      muscleMapPaths(["glutes"], [], [s]),
    );
    expect(front!.primary).toBe("");
    expect(front!.idle + back!.idle).toBe(muscleMapPaths(["glutes"], []).idle);
  });

  it("mirrors the left half around the figure's middle", () => {
    // The chest starts one unit from the front figure's middle, at x 130.
    expect(muscleMapPaths(["chest"], []).primary).toMatch(/^M131 48\.5 .*M129 48\.5 /);
  });
});

describe("muscleMapSideBox", () => {
  it("is the crop itself in a figure drawn at its own size", () => {
    const box = { x: 0, y: 0, width: 360, height: 270 };
    expect(muscleMapSideBox("front", box)).toEqual({ x: 35, y: 0, width: 145, height: 268 });
    expect(muscleMapSideBox("back", box)).toEqual({ x: 180, y: 0, width: 145, height: 268 });
  });

  it("follows the figure's place, size and the room left beside it", () => {
    // Half size, and 20 px spare at each side.
    const box = { x: 100, y: 50, width: 220, height: 135 };
    expect(muscleMapSideBox("back", box)).toEqual({ x: 210, y: 50, width: 72.5, height: 134 });
  });

  it("finds the bodies of the wide layout, which are further apart and lower", () => {
    const box = { x: 0, y: 0, width: 400, height: 300 };
    expect(muscleMapSideBox("front", box, "0 0 400 300", "wide")).toMatchObject({ x: 35, y: 15 });
    expect(muscleMapSideBox("back", box, "0 0 400 300", "wide")).toMatchObject({ x: 220, y: 15 });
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
