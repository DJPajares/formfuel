import {
  isEquipment,
  isExerciseCategory,
  isLibraryClip,
  isMuscle,
  parseExerciseVideo,
} from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { exerciseCategoryOf, EXERCISES } from "./exercises";
import { exerciseIdFor } from "./ids";

describe("seeded exercise library (PRD §7.2)", () => {
  it("has unique slugs", () => {
    const slugs = EXERCISES.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("gives every exercise a distinct id that depends only on its slug", () => {
    const ids = EXERCISES.map((e) => exerciseIdFor(e.slug));
    expect(new Set(ids).size).toBe(ids.length);
    // Pinned: changing how ids are derived would orphan every seeded row and its history.
    expect(exerciseIdFor("back-squat")).toBe("0193a8f0-0e00-7000-8000-523cca107576");
  });

  it.each(EXERCISES)("$slug has a primary muscle, a cue and known tags", (e) => {
    expect(e.primary.length).toBeGreaterThan(0);
    expect(e.cues.length).toBeGreaterThan(0);
    expect([...e.primary, ...e.secondary].every(isMuscle)).toBe(true);
    expect(isEquipment(e.equipment)).toBe(true);
    expect(isExerciseCategory(exerciseCategoryOf(e))).toBe(true);
  });

  it("gives every demo video a link the player can load", () => {
    // A demo video is optional, but one that is set must parse; an animation names a library clip.
    const unplayable = EXERCISES.filter(
      (e) =>
        (e.video !== undefined && !parseExerciseVideo(e.video)) ||
        (e.animation !== undefined && !isLibraryClip(e.animation)),
    );
    expect(unplayable.map((e) => e.slug)).toEqual([]);
  });

  it("never gives two exercises the same demo video", () => {
    const videos = EXERCISES.flatMap((e) => (e.video ? [e.video] : []));
    expect(new Set(videos).size).toBe(videos.length);
  });
});
