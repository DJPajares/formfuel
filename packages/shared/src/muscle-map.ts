import type { Muscle } from "./muscles";

/**
 * The front and back body diagram behind muscle indicators (brand README, Imagery): exercise
 * images (drawn by `packages/db`) and day muscle tags in the app share these shapes. Shapes carry
 * classes, not colours: `b` body, `i` idle muscle, `s` secondary, `p` primary. The web app styles
 * them with the `muscle-map` class in globals.css.
 *
 * Two layouts: `wide` is 400 by 300 (4:3) with the front at x = 110 and the back at x = 290, for
 * large diagrams and the exercise images. `compact` puts the figures close together so a small
 * 4:3 thumbnail can show them large; draw it with `MUSCLE_MAP_COMPACT_VIEWBOX`.
 */
type Shape = string;

const ellipse = (cx: number, cy: number, rx: number, ry: number): Shape =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const rect = (x: number, y: number, width: number, height: number, r: number): Shape =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}"/>`;
const path = (d: string): Shape => `<path d="${d}"/>`;

/**
 * Right-side shapes in figure coordinates (x = 0 is the body's midline, y = 0 the top of the
 * head, the soles at y = 256). Each is mirrored for the left side. Muscles with more than one
 * visible head (quads, hamstrings, calves, abs) have one shape per head.
 */
const FRONT: Partial<Record<Muscle, Shape[]>> = {
  traps: [path("M9 38 C14 41 22 43 31 45 C24 46 16 46 11 44 C10 42 9 40 9 38Z")],
  chest: [path("M2 46 C10 43 20 43 28 46 C31 54 33 60 34 66 C28 74 20 79 12 79 C7 79 3 77 2 75Z")],
  frontDelts: [
    path("M29 46 C35 45 40 46 42 51 C42 61 40 72 37 82 C35 75 34 69 34 65 C33 57 31 50 29 45Z"),
  ],
  sideDelts: [path("M43 50 C46 54 48 59 48 66 C47 73 44 79 39 84 C41 74 43 62 43 52Z")],
  biceps: [path("M36 86 C40 84 44 87 45 93 C45 99 43 102 40 103 C37 100 36 94 36 86Z")],
  forearms: [path("M39 106 C44 104 50 108 51 116 C51 126 49 134 47 138 C44 132 41 120 39 106Z")],
  abs: [
    rect(2, 82, 9, 10, 3),
    rect(2, 94, 9, 10, 3),
    rect(2, 106, 9, 10, 3),
    path("M2 118 L11 118 C11 126 8 132 2 137 Z"),
  ],
  obliques: [
    path(
      "M13 84 C19 81 24 82 27 86 C26 96 24 104 24 110 C26 116 27 120 26 124 C21 126 16 124 13 120 Z",
    ),
  ],
  abductors: [path("M25 128 C29 129 31 134 31 142 C30 150 28 154 26 154 C25 146 24 136 25 128Z")],
  quads: [
    path("M12 137 C16 135 20 139 21 148 C22 162 21 176 18 184 C15 180 13 168 12 150Z"),
    path(
      "M23 142 C27 146 29 154 29 166 C29 177 27 185 24 190 C21 188 20 183 21 175 C23 164 24 152 23 142Z",
    ),
    path("M9 166 C13 168 15 176 15 184 C14 190 11 192 9 190 C8 182 8 174 9 166Z"),
  ],
  adductors: [path("M3 140 C7 140 10 144 11 152 C11 160 9 166 7 170 C5 162 3 150 3 140Z")],
  calves: [
    path("M8 204 C11 208 12 218 11 228 C9 226 8 216 8 204Z"),
    path("M26 204 C28 210 28 220 26 228 C24 222 24 212 26 204Z"),
  ],
};

const BACK: Partial<Record<Muscle, Shape[]>> = {
  traps: [path("M0 31 L6 31 C8 37 14 42 31 47 C24 50 15 58 9 68 C6 74 3 80 0 86Z")],
  rearDelts: [path("M31 47 C36 45 41 49 42 54 C41 62 39 70 38 76 C35 70 32 64 31 58Z")],
  sideDelts: [path("M42 50 C46 54 48 60 48 67 C47 74 44 79 41 82 C40 74 40 64 42 54Z")],
  upperBack: [path("M12 66 C17 58 24 52 30 50 C32 58 32 66 30 74 C24 76 17 77 12 76 Z")],
  lats: [
    path(
      "M12 80 C18 79 24 78 29 76 C29 86 27 98 25 106 C21 116 14 118 10 116 C10 104 11 90 12 80Z",
    ),
  ],
  lowerBack: [path("M2 90 C5 89 7 90 8 92 C8 104 8 116 9 124 C6 126 3 126 2 126Z")],
  triceps: [path("M35 76 C40 72 45 76 46 86 C46 94 44 100 41 102 C38 98 36 88 35 76Z")],
  forearms: [path("M39 106 C44 104 50 108 51 116 C51 126 49 134 47 138 C44 132 41 120 39 106Z")],
  abductors: [path("M12 118 C18 114 24 116 28 122 C27 125 25 126 24 124 C20 122 16 121 12 122Z")],
  glutes: [path("M2 126 C8 120 18 120 26 124 C31 130 31 140 27 146 C21 150 10 150 2 148Z")],
  hamstrings: [
    path(
      "M9 152 C12 151 14 152 15 154 C15 168 14 182 13 190 C11 190 9 186 8 180 C8 170 8 160 9 152Z",
    ),
    path(
      "M17 154 C21 152 26 152 28 154 C28 168 26 182 23 190 C20 190 18 186 17 180 C16 170 16 162 17 154Z",
    ),
  ],
  adductors: [path("M5 151 C7 151 9 153 9 157 C9 163 8 168 7 171 C6 165 5 158 5 151Z")],
  calves: [
    path("M9 200 C13 198 17 202 17 212 C17 222 15 230 13 232 C10 228 8 218 9 200Z"),
    path("M19 200 C24 200 27 206 27 214 C27 222 24 228 21 230 C19 222 18 210 19 200Z"),
  ],
};

/** The plain body the muscles sit on, right side only (mirrored like the muscles). */
const SILHOUETTE = [
  // Head.
  ellipse(0, 16, 12, 15),
  // Neck, shoulder, arm and hand, then down the torso and leg to the foot.
  path(
    "M0 28 L7 29 C7 34 8 37 11 39 C17 42 26 42 33 45 C42 47 49 54 49 65 C48 76 47 86 47 96 C48 100 50 106 51 112 C53 122 52 132 50 140 C53 146 53 156 49 160 C46 162 43 158 43 152 L43 141 C41 130 39 116 38 104 C36 96 35 86 34 76 L31 74 C30 86 26 98 25 108 C26 116 30 122 31 130 C33 150 31 172 27 192 C26 198 27 204 28 212 C29 224 24 236 21 244 C24 248 26 254 22 256 L10 256 C8 254 8 250 10 246 C10 238 8 226 7 214 C6 206 7 200 8 194 C6 176 4 156 2 140 L0 139 Z",
  ),
];

function mirror(shapes: string): string {
  return `<g>${shapes}</g><g transform="scale(-1 1)">${shapes}</g>`;
}

function figure(
  x: number,
  y: number,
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
    `<g transform="translate(${x} ${y})">`,
    `<g class="b">${mirror(SILHOUETTE.join(""))}</g>`,
    layer("i", (m) => !primary.has(m) && !secondary.has(m)),
    layer("s", (m) => secondary.has(m) && !primary.has(m)),
    layer("p", (m) => primary.has(m)),
    `</g>`,
  ].join("");
}

export type MuscleMapLayout = "wide" | "compact";

/** The viewBox for the `compact` layout: 4:3, the two figures filling its height. */
export const MUSCLE_MAP_COMPACT_VIEWBOX = "20 0 360 270";

const LAYOUTS: Record<MuscleMapLayout, { front: number; back: number; y: number }> = {
  wide: { front: 110, back: 290, y: 22 },
  compact: { front: 141, back: 259, y: 7 },
};

/** The two figures (front, then back) as SVG markup, coloured by the classes above. */
export function muscleMapFigures(
  primary: readonly Muscle[],
  secondary: readonly Muscle[],
  layout: MuscleMapLayout = "wide",
): [front: string, back: string] {
  const p = new Set(primary);
  const s = new Set(secondary);
  const { front, back, y } = LAYOUTS[layout];
  return [figure(front, y, FRONT, p, s), figure(back, y, BACK, p, s)];
}
