import type { Muscle } from "@formfuel/shared";

/**
 * Draws an exercise's image: a front and back body diagram (4:3) with its primary muscles in the
 * strong colour and its secondary muscles in the soft one. Colours follow the viewer's light or
 * dark setting. Change a colour here and run `pnpm --filter @formfuel/db images` to redraw all.
 */
export const MUSCLE_MAP_COLORS = {
  // Primary and secondary match the --muscle-primary and --muscle-secondary tokens.
  dark: { body: "#1a2540", idle: "#2a3858", primary: "#38b0f8", secondary: "#3b82d6" },
  light: { body: "#e2e8f0", idle: "#cbd5e1", primary: "#1d4ed8", secondary: "#5b84e8" },
} as const;

type Shape = string;

const ellipse = (cx: number, cy: number, rx: number, ry: number, rotate = 0): Shape =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"${rotate ? ` transform="rotate(${rotate} ${cx} ${cy})"` : ""}/>`;
const path = (d: string): Shape => `<path d="${d}"/>`;

/**
 * Right-side shapes in figure coordinates (x = 0 is the body's midline, y = 0 the top of the
 * head). Each is mirrored for the left side.
 */
const FRONT: Partial<Record<Muscle, Shape[]>> = {
  traps: [path("M6 35 L21 43 L8 46 Z")],
  frontDelts: [ellipse(26, 54, 7, 10)],
  sideDelts: [ellipse(34, 53, 6, 10, -15)],
  chest: [path("M2 47 C14 43 25 47 27 59 C25 71 12 75 2 71 Z")],
  biceps: [ellipse(35, 79, 6.5, 14, -8)],
  forearms: [ellipse(40, 112, 5.5, 17, -10)],
  abs: [path("M2 77 L12 76 L13 126 C9 130 5 131 2 131 Z")],
  obliques: [path("M14 78 L25 73 L24 116 L14 128 Z")],
  abductors: [ellipse(25, 137, 5, 9)],
  quads: [path("M8 140 C22 136 30 150 28 176 C26 196 20 204 14 204 C9 196 7 170 8 140 Z")],
  adductors: [path("M2 140 L8 141 L9 180 L3 176 Z")],
};

const BACK: Partial<Record<Muscle, Shape[]>> = {
  traps: [path("M0 32 L8 33 L22 45 L12 53 L0 72 Z")],
  rearDelts: [ellipse(29, 54, 7, 8)],
  sideDelts: [ellipse(35, 53, 5.5, 10, -15)],
  upperBack: [path("M2 70 L13 55 L23 58 L22 74 L2 84 Z")],
  lats: [path("M9 86 L23 75 L28 83 L23 112 L11 118 Z")],
  lowerBack: [path("M2 98 L9 102 L9 126 L2 128 Z")],
  triceps: [ellipse(35, 79, 6.5, 14, -8)],
  forearms: [ellipse(40, 112, 5.5, 17, -10)],
  abductors: [ellipse(24, 131, 6, 8)],
  glutes: [ellipse(13, 143, 12, 13)],
  hamstrings: [path("M8 158 C20 154 26 166 25 182 C24 198 19 206 14 206 C9 198 7 178 8 158 Z")],
  adductors: [path("M2 158 L7 159 L8 190 L3 186 Z")],
  calves: [ellipse(17, 230, 7.5, 19)],
};

/** The plain body the muscles sit on, right side only (mirrored like the muscles). */
const SILHOUETTE = [
  `<circle cx="0" cy="17" r="13"/>`,
  path("M0 30 L7 30 L8 40 L0 40 Z"),
  // Torso, from the shoulder down to the hip.
  path("M0 40 L20 42 C32 44 40 50 40 62 L30 76 L27 118 L28 134 L0 138 Z"),
  // Arm and hand.
  path("M31 62 C40 60 44 72 43 92 L48 128 C48 136 42 138 39 132 L33 96 L29 76 Z"),
  ellipse(45, 140, 4.5, 7),
  // Leg and foot.
  path("M0 136 L29 132 C32 160 28 190 24 210 L23 244 C22 252 14 254 12 246 L8 210 L1 150 Z"),
  ellipse(17, 254, 6, 4),
];

function mirror(shapes: string): string {
  return `<g>${shapes}</g><g transform="scale(-1 1)">${shapes}</g>`;
}

function figure(
  x: number,
  regions: Partial<Record<Muscle, Shape[]>>,
  primary: ReadonlySet<Muscle>,
  secondary: ReadonlySet<Muscle>,
): string {
  const layer = (cls: string, keep: (m: Muscle) => boolean) => {
    const shapes = (Object.entries(regions) as [Muscle, Shape[]][])
      .filter(([m]) => keep(m))
      .flatMap(([, s]) => s)
      .join("");
    return shapes ? `<g class="${cls}">${mirror(shapes)}</g>` : "";
  };
  return [
    `<g transform="translate(${x} 22)">`,
    `<g class="b">${mirror(SILHOUETTE.join(""))}</g>`,
    layer("i", (m) => !primary.has(m) && !secondary.has(m)),
    layer("s", (m) => secondary.has(m) && !primary.has(m)),
    layer("p", (m) => primary.has(m)),
    `</g>`,
  ].join("");
}

export function renderMuscleMap(primary: readonly Muscle[], secondary: readonly Muscle[]): string {
  const p = new Set(primary);
  const s = new Set(secondary);
  const { dark, light } = MUSCLE_MAP_COLORS;
  const style = [
    `.b{fill:${dark.body}}.i{fill:${dark.idle}}.p{fill:${dark.primary}}.s{fill:${dark.secondary}}`,
    `@media (prefers-color-scheme: light){.b{fill:${light.body}}.i{fill:${light.idle}}.p{fill:${light.primary}}.s{fill:${light.secondary}}}`,
  ].join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">`,
    `<style>${style}</style>`,
    figure(110, FRONT, p, s),
    figure(290, BACK, p, s),
    `</svg>`,
    "",
  ].join("\n");
}
