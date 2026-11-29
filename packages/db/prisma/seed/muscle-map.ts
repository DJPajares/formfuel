import { type Muscle, muscleMapFigures } from "@formfuel/shared";

/**
 * Draws an exercise's image: the shared front and back body diagram (4:3) with its primary muscles in the
 * strong colour and its secondary muscles in the soft one. Colours follow the viewer's light or
 * dark setting. Change a colour here and run `pnpm --filter @formfuel/db images` to redraw all.
 */
export const MUSCLE_MAP_COLORS = {
  // Primary and secondary match the --muscle-primary and --muscle-secondary tokens.
  dark: { body: "#1a2540", idle: "#2a3858", primary: "#38b0f8", secondary: "#3b82d6" },
  light: { body: "#e2e8f0", idle: "#cbd5e1", primary: "#1d4ed8", secondary: "#5b84e8" },
} as const;

export function renderMuscleMap(primary: readonly Muscle[], secondary: readonly Muscle[]): string {
  const { dark, light } = MUSCLE_MAP_COLORS;
  const style = [
    `.b{fill:${dark.body}}.i{fill:${dark.idle}}.p{fill:${dark.primary}}.s{fill:${dark.secondary}}`,
    `@media (prefers-color-scheme: light){.b{fill:${light.body}}.i{fill:${light.idle}}.p{fill:${light.primary}}.s{fill:${light.secondary}}}`,
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">`,
    `<style>${style}</style>`,
    ...muscleMapFigures(primary, secondary),
    `</svg>`,
    "",
  ].join("\n");
}
