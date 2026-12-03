import { type Muscle, muscleMapFigures } from "@formfuel/shared";

/**
 * Draws an exercise's image: the shared front and back body diagram (4:3) with its primary muscles in the
 * strong colour and its secondary muscles in the soft one. Colours follow the viewer's light or
 * dark setting. Change a colour here and run `pnpm --filter @formfuel/db images` to redraw all.
 */
export const MUSCLE_MAP_COLORS = {
  // These match the --muscle-* tokens in apps/web/app/globals.css.
  dark: { body: "#1a2540", idle: "#27365c", primary: "#38b0f8", secondary: "#367db6" },
  light: { body: "#e2e8f0", idle: "#c5d0de", primary: "#1d4ed8", secondary: "#5e87de" },
} as const;

export function renderMuscleMap(primary: readonly Muscle[], secondary: readonly Muscle[]): string {
  const { dark, light } = MUSCLE_MAP_COLORS;
  const style = [
    `.i,.s,.p{stroke:${dark.body};stroke-width:.9;stroke-linejoin:round}`,
    `.b{fill:${dark.body}}.i{fill:${dark.idle}}.p{fill:${dark.primary}}.s{fill:${dark.secondary}}`,
    `@media (prefers-color-scheme: light){.i,.s,.p{stroke:${light.body}}.b{fill:${light.body}}.i{fill:${light.idle}}.p{fill:${light.primary}}.s{fill:${light.secondary}}}`,
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">`,
    `<style>${style}</style>`,
    ...muscleMapFigures(primary, secondary),
    `</svg>`,
    "",
  ].join("\n");
}
