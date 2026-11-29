import { existsSync, readFileSync } from "node:fs";
import { isEquipment, isMuscle } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { EXERCISES } from "./exercises";
import { exerciseImagePath } from "./images";
import { renderMuscleMap } from "./muscle-map";

const imageUrl = (slug: string) => new URL(`images/${exerciseImagePath(slug)}`, import.meta.url);

describe("seeded exercise library (PRD §7.2)", () => {
  it("has unique slugs", () => {
    const slugs = EXERCISES.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(EXERCISES)("$slug has a primary muscle, a cue and known tags", (e) => {
    expect(e.primary.length).toBeGreaterThan(0);
    expect(e.cues.length).toBeGreaterThan(0);
    expect([...e.primary, ...e.secondary].every(isMuscle)).toBe(true);
    expect(isEquipment(e.equipment)).toBe(true);
  });

  it.each(EXERCISES)("$slug has an up-to-date image", (e) => {
    const url = imageUrl(e.slug);
    expect(existsSync(url)).toBe(true);
    // Fails when muscles or colours changed without running `pnpm --filter @formfuel/db images`.
    expect(readFileSync(url, "utf8")).toBe(renderMuscleMap(e.primary, e.secondary));
  });
});
