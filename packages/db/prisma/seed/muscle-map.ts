import { type Muscle, muscleMapDefs, muscleMapFigures } from "@formfuel/shared";

/**
 * Draws an exercise's image: the shared front and back body diagram (4:3) with its primary muscles in the
 * strong colour and its secondary muscles in the soft one. Colours follow the viewer's light or
 * dark setting. Change a colour here and run `pnpm --filter @formfuel/db images` to redraw all.
 */
export const MUSCLE_MAP_COLORS = {
  // These match the --muscle-* tokens in apps/web/app/globals.css.
  dark: {
    body: "#1a2540",
    idle: "#27365c",
    groove: "#0f1830",
    primary: "#38b0f8",
    secondary: "#367db6",
  },
  light: {
    body: "#e2e8f0",
    idle: "#c5d0de",
    groove: "#a9b6c8",
    primary: "#1d4ed8",
    secondary: "#5780d6",
  },
} as const;

export function renderMuscleMap(primary: readonly Muscle[], secondary: readonly Muscle[]): string {
  const { dark, light } = MUSCLE_MAP_COLORS;
  // The same rules as `.muscle-map` in apps/web/app/globals.css. No fibre texture: these images
  // are usually shown small.
  const colors = (c: (typeof MUSCLE_MAP_COLORS)["dark" | "light"]) =>
    `.n,.i,.s,.p{stroke:${c.groove}}.b{fill:${c.body}}.n,.i{fill:${c.idle}}.p{fill:${c.primary}}.s{fill:${c.secondary}}`;
  const style = [
    ".n,.i,.s,.p{stroke-width:.4;stroke-linejoin:round}",
    ".dk{fill:#000;opacity:.16}.hl{fill:#fff;opacity:.13}",
    ".ln{fill:none;stroke:#000;stroke-width:.35;stroke-linecap:round;opacity:.35}",
    colors(dark),
    `@media (prefers-color-scheme: light){${colors(light)}}`,
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">`,
    `<style>${style}</style>`,
    muscleMapDefs(),
    ...muscleMapFigures(primary, secondary),
    `</svg>`,
    "",
  ].join("\n");
}
