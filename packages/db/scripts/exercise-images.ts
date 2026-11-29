/**
 * Redraws every seeded exercise's image into prisma/seed/images/<slug>.svg.
 * Run with `pnpm --filter @formfuel/db images`, then commit the files and upload them to the
 * `formfuel-exercise-images` bucket.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { EXERCISES } from "../prisma/seed/exercises";
import { renderMuscleMap } from "../prisma/seed/muscle-map";

const dir = new URL("../prisma/seed/images/", import.meta.url);
mkdirSync(dir, { recursive: true });
for (const file of readdirSync(dir)) rmSync(new URL(file, dir));
for (const e of EXERCISES) {
  writeFileSync(new URL(`${e.slug}.svg`, dir), renderMuscleMap(e.primary, e.secondary));
}
console.info(`Drew ${EXERCISES.length} exercise images.`);
