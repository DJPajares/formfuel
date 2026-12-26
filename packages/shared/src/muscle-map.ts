import type { Muscle } from "./muscles";

/**
 * The front and back body figure behind muscle indicators (brand README, Imagery): exercise images
 * (drawn by `packages/db`) and the app's muscle diagrams share these shapes. It is traced from an
 * anatomical reference figure (standing, arms slightly out). Shapes carry classes, not colours:
 * `b` body, `n` context anatomy that is never a target, `i` idle muscle, `s` secondary, `p` primary,
 * `t` muscle-fibre texture, `d` face, hand and foot shading. The web app styles them with the
 * `muscle-map` class in globals.css; `packages/db` inlines the same rules.
 *
 * Every SVG that draws the figure needs `muscleMapDefs` once, with the same `id` the figures were
 * drawn with: it holds the soft edge-shading filter and, with `texture`, one clip path per muscle.
 *
 * Two layouts: `wide` is 400 by 300 (4:3) with the front at x = 110 and the back at x = 290, for
 * large diagrams and the exercise images. `compact` puts the figures close together so a small
 * 4:3 thumbnail can show them large; draw it with `MUSCLE_MAP_COMPACT_VIEWBOX`.
 */
type Region = readonly [muscle: Muscle | null, d: string];

/**
 * Right-side shapes in figure coordinates (x = 0 is the body's midline, y = 0 the top of the
 * head, the soles at y = 256). Each is mirrored for the left side. Muscles with more than one
 * visible head have one shape per head. `null` marks context anatomy that is never a target.
 */
const FRONT: readonly Region[] = [
  [null, "M7 22 C9 25 8.5 30 7.5 33 C6 36 4 39 2 41 L1 40 C3 35 5 28 7 22Z"],
  [null, "M19 64 C21 64 23 63.5 24 63 C24 68 23.5 72 22.5 76 C20.5 74 19.5 70 19 64Z"],
  [null, "M37 70 C40 74 42.5 80 43.5 86 L41 88 C40 82 38.5 76 37 70Z"],
  [null, "M18 114 L20 116 C16 130 11 146 7 154 L5.5 152 C9 144 14 128 18 114Z"],
  [null, "M10 180 C13 178.5 16 179 17.5 181 C17.5 186 15.5 190 13 190.5 C11 189.5 9.5 186 10 180Z"],
  [
    null,
    "M13.5 192 C16.5 195 18 203 17.8 212 C17.5 222 16 230 15 236 C13.5 226 12.8 206 13.5 192Z",
  ],
  ["traps", "M8 31.5 C12 34.5 17 37 21 39.5 C17 40.5 12 40.5 9 40 C8 37 8 34 8 31.5Z"],
  [
    "chest",
    "M1 41.5 C8 40.5 16 41 22 43 C24.5 46 25.5 52 25 58 C23 62 18 64.5 11 65 C6 65.5 3 64.5 1 62.5Z",
  ],
  [
    "frontDelts",
    "M23 42.5 C26 41 28.5 41 30 41.5 C30.5 49 30.5 57 29.5 65 C27.5 61 25.5 55 24.5 48Z",
  ],
  ["sideDelts", "M31 41.5 C35 42.5 37.8 46 38.2 52 C38.3 58 36 62 31 66 C31.8 58 32 49 31 41.5Z"],
  [
    "biceps",
    "M27 64 C30 62 33.5 64 35.5 69 C38 75 39.5 82 39 87 C37 89 34.5 88 33 85 C30.5 78 28 71 27 64Z",
  ],
  ["forearms", "M41 88 C45 87 48 90 50 96 C52 102 52 106 51 110 C48 104 44 97 41 88Z"],
  ["forearms", "M34 89 C37 88 40 90 42 94 C45 100 48 106 49 111 L46 112 C42 106 37 98 34 89Z"],
  ["abs", "M1 66.5 C4 65.5 7 65.5 9 66.5 L9 73 C6.5 73.5 3.5 73.5 1 73.5Z"],
  ["abs", "M1 75.5 C4 75 7 75 9.2 75.5 L9.2 82 C6.5 82.5 3.5 82.5 1 82.5Z"],
  ["abs", "M1 84.5 C4 84 7 84 9.2 84.5 L9 91 C6.5 91.5 3.5 91.5 1 91.5Z"],
  ["abs", "M1 93.5 L9 93.5 C9 104 7.5 116 3 127.5 L1 128Z"],
  [
    "obliques",
    "M10.5 76 C14 74 17.5 74 20 76 C20 84 19.5 92 20.5 100 C21 104 21 107 20 109 C16 114 12 119 9.5 123 C10 112 10.5 94 10.5 76Z",
  ],
  [
    "abductors",
    "M20.5 110 C23 113 24.5 119 24.5 126 C24 131 23 135 22 138 C20.5 131 19.5 122 20.5 110Z",
  ],
  ["adductors", "M1.5 134 C4.5 134 8 136 10.5 140 C10 146 8 151 6 155 C4 150 2 142 1.5 134Z"],
  [
    "quads",
    "M14 124 C17 126 19 134 19.5 146 C20 158 19 168 17 175 C14.5 170 13 160 12.5 148 C12.2 138 12.5 130 14 124Z",
  ],
  [
    "quads",
    "M21 129 C24.5 135 26.5 146 26.3 158 C26 168 23.5 175 19.5 179 C20.5 170 21.2 160 21 148 C21 142 20.8 135 21 129Z",
  ],
  ["quads", "M7 155 C10.5 158 13 164 14 170 C14 175 12 178 9.5 178 C7.5 172 6.5 163 7 155Z"],
  ["calves", "M7.5 193 C10 196 11 204 11 212 C10.5 218 9.5 222 8.5 224 C7 216 6.5 204 7.5 193Z"],
  ["calves", "M19 194 C21 198 21.5 206 21 214 C20.5 221 19.5 226 18.5 229 C18 218 18 205 19 194Z"],
];

const BACK: readonly Region[] = [
  [
    null,
    "M8 214 C11 217 16 217 19.5 212 C19.5 220 17.5 228 15.5 234 L12 234 C10 228 8.5 221 8 214Z",
  ],
  ["traps", "M0 18 L5 19 C6 26 7 32 9 36 C14 39 19 41 25 42.5 C20 45 15 48 12 52 C8 62 4 78 0 96Z"],
  ["rearDelts", "M21 45 C24 43 28 42.5 30 43 C31 50 30.5 57 29 64 C26 60 23 54 21 45Z"],
  ["sideDelts", "M31 43 C34 44.5 36 48 36.5 53 C36.8 58 35 62 31 66 C31.5 58 31.8 50 31 43Z"],
  [
    "upperBack",
    "M12.5 53 C15 50 18 48.5 21 47.5 C23 52 25 57 25.5 63 C21 65 17 66 13 66 C12 62 12 57 12.5 53Z",
  ],
  [
    "lats",
    "M12.5 68 C17 67.5 21 66.5 24.5 65 C24 72 23 80 21.5 88 C20 96 17 102 12 106 C9.5 107 8 106 7.5 104 C9 92 11 80 12.5 68Z",
  ],
  ["lowerBack", "M1.5 92 C3.5 91 5.5 91.5 6.5 93 C7 101 7 109 7 116 C5 118 3 118.5 1.5 118Z"],
  ["obliques", "M14 104 C17 101 20 98.5 21.5 97 C21.5 102 22 107 21.5 111 C19 110 16 108 14 104Z"],
  [
    "triceps",
    "M26.5 63 C29 62 31.5 63.5 32.5 66 C34 73 35 80 35.5 87 C33.5 88 31.5 86.5 30.5 83.5 C29 77 27.5 70 26.5 63Z",
  ],
  [
    "triceps",
    "M33 62 C36 63 38.5 66 40 70 C42 76 43.5 82 44 88 C41.5 87 39 85 37.5 81 C35.5 75 34 68 33 62Z",
  ],
  [
    "forearms",
    "M37 88 C40.5 87 43.5 88.5 46 92 C49 98 51 104 52 110 L48.5 111.5 C45 104 40.5 96 37 88Z",
  ],
  [
    "forearms",
    "M34.5 91 C37 93 40 98 43 104 C44.5 107 45.5 110 46 112 L44 112.5 C40.5 106 37 99 34.5 91Z",
  ],
  ["abductors", "M9 112 C13 108 18 106 21.5 106 C22.5 110 23 114 22.5 118 C18 116 13 115.5 9 117Z"],
  [
    "glutes",
    "M1 118 C7 114 17 114 23.5 118.5 C26.5 124 26.5 132 23.5 137.5 C18 141.5 8 141.5 1 139Z",
  ],
  ["adductors", "M1.5 138 C3 138 4 140 4 143 C4 150 3.5 156 3 160 C2 154 1.5 146 1.5 138Z"],
  [
    "hamstrings",
    "M14 141.5 C18 140.5 23 142 25.5 145 C26.5 156 25 168 20.5 179 C17.5 177 15 170 14 162 C13.5 155 13.5 148 14 141.5Z",
  ],
  [
    "hamstrings",
    "M4.5 142 C7.5 140.5 10.5 140.5 12.8 142 C13 153 12.8 165 12 178 C9.5 176 7.5 170 6 162 C5 155 4.5 148 4.5 142Z",
  ],
  [
    "calves",
    "M6.5 186 C9 184.5 12 185 13.5 187 C14 195 13.5 206 12 214 C9.5 214 7.5 210 6.8 204 C6 197 6 191 6.5 186Z",
  ],
  [
    "calves",
    "M15 186 C18 185 21 186.5 22.3 189.5 C23 197 22 205 19.5 211 C17.5 213 15.5 213.5 14.5 212 C14.2 204 14.3 195 15 186Z",
  ],
];

/** The body outline, right half, traced from the reference (mirrored like the muscles). */
const OUTLINE_FRONT =
  "M0 0.7C0.1 0.9 -0.1 1.9 0.5 1.9C1.1 1.9 2.5 0.8 3.5 0.7C4.4 0.6 5.4 0.9 6.1 1.2" +
  "C6.9 1.4 7.1 1.3 7.9 2.1C8.7 2.8 10.5 4.3 11.2 5.6C11.9 6.9 11.9 8.7 12.1 9.8" +
  "C12.3 10.9 11.9 11.5 12.2 12.3C12.5 13 13.4 13.7 13.7 14.1" +
  "C14 14.5 14.1 14.2 14 14.9C13.9 15.7 13.4 17.6 13.1 18.6" +
  "C12.7 19.5 12.4 20.1 11.9 20.7C11.4 21.4 10.7 21.6 10.3 22.4" +
  "C9.9 23.2 9.7 23.8 9.5 25.4C9.4 26.9 9.4 30.4 9.5 31.7C9.5 33 9.7 32.7 10 33.1" +
  "C10.3 33.5 10.3 33.5 11.1 34C12 34.4 13.7 35.4 15.1 36" +
  "C16.5 36.6 18.5 37.2 19.4 37.5C20.2 37.9 19.8 37.7 20.1 38.2" +
  "C20.4 38.6 20.9 40 21.4 40.3C22 40.6 22.9 40 23.5 40" +
  "C24.2 40.1 24.9 40.4 25.5 40.4C26.2 40.4 26.7 40 27.5 40" +
  "C28.4 40.1 29.7 40.4 30.5 40.8C31.4 41.2 31.8 41.5 32.6 42.4" +
  "C33.4 43.2 34.7 44.8 35.4 45.9C36.1 47 36.4 47.9 36.8 49.1" +
  "C37.2 50.3 37.7 51.3 37.9 53.2C38.1 55.2 37.8 59 38 60.7" +
  "C38.3 62.4 38.9 61.9 39.6 63.5C40.3 65.1 41.5 67.9 42.2 70.1" +
  "C43 72.4 43.8 75.3 44.3 76.9C44.9 78.6 45 78.7 45.6 79.9" +
  "C46.2 81.2 47.5 83.3 48.1 84.4C48.6 85.4 48.1 84 48.7 86.2" +
  "C49.4 88.4 51.3 95.3 51.8 97.5C52.3 99.6 51.6 97.5 52 99.2" +
  "C52.3 100.8 53.4 105.2 54 107.3C54.6 109.3 55.2 110.4 55.6 111.4" +
  "C55.9 112.5 55.8 112.8 56.1 113.6C56.5 114.3 57.1 115.3 57.8 115.8" +
  "C58.4 116.3 59.2 116.1 60 116.4C60.9 116.8 62 117.4 62.8 118" +
  "C63.5 118.6 63.8 119.3 64.5 120C65.2 120.6 66.4 121.2 66.9 121.7" +
  "C67.5 122.3 67.7 122.8 67.8 123.2C67.9 123.6 67.9 124 67.4 124.3" +
  "C66.8 124.5 65.2 124.5 64.7 124.6C64.1 124.8 64.2 124.9 64.1 125.1" +
  "C64 125.3 63.9 124.9 63.8 125.8C63.8 126.8 63.6 129.3 63.9 131" +
  "C64.2 132.6 65.5 134.5 65.8 135.8C66.1 137 65.9 137.9 65.8 138.4" +
  "C65.8 139 65.9 139 65.6 139.3C65.2 139.6 64.1 139.6 63.6 140.1" +
  "C63.2 140.6 63.1 141.8 62.8 142.2C62.5 142.7 62.7 142.8 61.8 142.8" +
  "C61 142.8 58.9 142.7 57.9 142.2C56.9 141.8 56.6 140.7 55.9 140.2" +
  "C55.2 139.8 54.2 139.7 53.7 139.4C53.2 139.1 53.7 140.3 53 138.4" +
  "C52.3 136.6 50.3 131.2 49.5 128.5C48.7 125.8 48.2 123.6 48.1 122" +
  "C47.9 120.5 48.7 120.3 48.6 119.4C48.6 118.5 48.2 117.7 47.7 116.6" +
  "C47.2 115.4 47 114.5 45.6 112.2C44.1 110 40.5 105.1 39 103" +
  "C37.5 100.8 37.4 100.4 36.7 99.2C36 97.9 35.2 96.4 34.7 95.2" +
  "C34.2 94 34.2 94.3 33.6 92C33 89.8 32.2 84.5 31.2 81.6" +
  "C30.2 78.7 28.5 75.9 27.7 74.6C27 73.3 27.1 73.7 26.7 73.6" +
  "C26.3 73.5 25.9 73.4 25.4 74C24.9 74.7 24.3 75.4 23.6 77.4" +
  "C22.8 79.5 21.3 83.5 20.8 86.2C20.4 89 20.6 92.2 20.7 94" +
  "C20.8 95.8 21.3 95 21.4 96.8C21.5 98.6 21.2 102.8 21.4 104.8" +
  "C21.6 106.8 22.3 107.5 22.6 108.8C22.9 110.1 23.2 111 23.4 112.6" +
  "C23.5 114.1 23.1 115.6 23.4 118.1C23.7 120.5 25 125.6 25.3 127.5" +
  "C25.6 129.4 25.2 128.6 25.4 129.7C25.7 130.8 26.4 133 26.6 134.1" +
  "C26.9 135.2 26.5 134.9 26.8 136.3C27 137.7 27.8 140.9 28 142.4" +
  "C28.2 143.9 27.9 144.3 28 145.2C28.1 146.2 28.6 145.9 28.7 147.9" +
  "C28.8 149.9 28.8 155.1 28.7 157C28.6 159 28.2 158.7 28 159.7" +
  "C27.9 160.7 28.5 161 27.9 163C27.4 165 25.4 169.8 24.8 171.8" +
  "C24.2 173.7 24.2 173.7 24.1 174.6C24 175.5 24.1 176.2 24 177.1" +
  "C23.9 177.9 23.5 177.8 23.4 179.7C23.3 181.7 23.3 186.9 23.4 188.8" +
  "C23.5 190.8 23.9 190.5 24 191.5C24.1 192.5 23.9 194 24.1 195" +
  "C24.2 196 24.6 195.6 24.7 197.5C24.8 199.3 24.8 204.2 24.7 206.1" +
  "C24.6 208 24.2 207.6 24.1 208.7C23.9 209.9 24.1 211.8 24 212.9" +
  "C23.9 214 23.5 214.2 23.4 215.4C23.3 216.6 23.5 218.9 23.4 220.2" +
  "C23.3 221.4 22.8 221.1 22.7 222.8C22.6 224.6 22.8 228.9 22.7 230.6" +
  "C22.6 232.4 22.2 231.2 22.1 233.5C21.9 235.7 22 241.9 22.1 243.9" +
  "C22.1 245.9 22.2 244.9 22.6 245.7C23 246.6 23.4 247.7 24.5 249" +
  "C25.6 250.4 28.4 252.9 29.2 253.8C30 254.8 29.4 254.4 29.3 254.7" +
  "C29.3 255 29.2 255.4 29 255.7C28.8 255.9 28.6 256.1 28.4 256.2" +
  "C28.1 256.4 29.3 256.5 27.5 256.5C25.8 256.5 19.9 256.8 17.7 256.4" +
  "C15.6 256.1 15.5 254.9 14.6 254.4C13.7 253.9 12.9 253.9 12.4 253.5" +
  "C12 253.1 11.8 254.3 11.6 252.2C11.5 250.1 11.5 243.1 11.6 240.7" +
  "C11.7 238.4 12.1 239.4 12.3 238.1C12.4 236.7 12.6 235.2 12.3 232.6" +
  "C11.9 230.1 10.6 225.4 10.3 222.8C10 220.2 10.6 218.9 10.2 217" +
  "C9.9 215.1 8.7 213.1 8.1 211.4C7.6 209.7 7.1 207.8 7 206.8" +
  "C6.8 205.7 6.9 205.8 7 205.1C7.1 204.4 7.5 204 7.6 202.8" +
  "C7.7 201.5 7.5 198.8 7.6 197.5C7.7 196.2 8.2 195.9 8.3 195" +
  "C8.4 194.1 8.2 193 8.3 192.2C8.4 191.3 8.8 190.6 8.9 190" +
  "C9 189.5 9.1 189.8 8.9 188.8C8.7 187.9 7.9 185.4 7.7 184" +
  "C7.5 182.7 7.9 182.4 7.6 180.6C7.2 178.7 6 174.4 5.7 172.8" +
  "C5.4 171.1 5.7 171.3 5.6 170.6C5.5 169.9 5.1 169.3 5 168.5" +
  "C4.9 167.6 5.2 167.1 5 165.6C4.7 164.1 3.9 160.9 3.7 159.5" +
  "C3.5 158.1 3.7 158.1 3.6 157.3C3.5 156.6 3.1 156.1 3 155.2" +
  "C2.9 154.3 3 152.9 2.9 152C2.8 151.2 2.4 152.6 2.3 149.9" +
  "C2.2 147.2 2.4 138.4 2.3 135.8C2.2 133.2 2.1 134.6 1.8 134.1" +
  "C1.5 133.7 1 133.4 0.7 133.3C0.4 133.1 0.1 133.3 0 133.3Z";
const OUTLINE_BACK =
  "M0 0.7C0.1 0.9 -0.1 1.9 0.5 1.9C1.1 1.9 2.5 0.8 3.5 0.7C4.4 0.6 5.4 0.9 6.1 1.2" +
  "C6.9 1.4 7.1 1.3 7.9 2.1C8.7 2.8 10.5 4.3 11.2 5.6C11.9 6.9 11.9 8.7 12.1 9.8" +
  "C12.3 10.9 11.9 11.5 12.2 12.3C12.5 13 13.4 13.7 13.7 14.1" +
  "C14 14.5 14.1 14.2 14 14.9C13.9 15.7 13.4 17.6 13.1 18.6" +
  "C12.7 19.5 12.4 20.1 11.9 20.7C11.4 21.4 10.7 21.6 10.3 22.4" +
  "C9.9 23.2 9.7 23.8 9.5 25.4C9.4 26.9 9.4 30.5 9.5 31.7" +
  "C9.5 32.9 9.5 32.2 9.6 32.5C9.8 32.7 9.8 32.9 10.3 33.2" +
  "C10.8 33.6 11.4 34 12.4 34.6C13.5 35.2 15.1 36.1 16.4 36.6" +
  "C17.7 37.1 19.2 37.4 20.1 37.7C20.9 37.9 21.1 38 21.5 38.3" +
  "C21.9 38.6 22.2 38.9 22.5 39.5C22.7 40.1 22.7 41.4 23 41.9" +
  "C23.2 42.5 23.5 42.7 23.9 42.8C24.2 43 24.4 43.2 25 42.9" +
  "C25.7 42.5 27.1 41.3 27.9 40.9C28.6 40.5 28.9 40.6 29.3 40.6" +
  "C29.8 40.6 29.9 40.6 30.5 41C31.1 41.3 32.2 41.9 33 42.6" +
  "C33.7 43.3 34.5 44.4 35 45.3C35.6 46.1 35.8 46.4 36.3 47.6" +
  "C36.8 48.8 37.6 50.6 37.9 52.6C38.2 54.5 37.9 58.1 38 59.5" +
  "C38 60.9 37.8 59.7 38.3 60.8C38.8 62 40 63.6 41 66.3C42 69 43.1 73.9 44.3 76.9" +
  "C45.5 79.9 46.9 81.5 48.1 84.4C49.2 87.3 50.6 92.3 51.1 94.2" +
  "C51.7 96.1 51 94.4 51.3 95.8C51.6 97.3 52.7 100.9 53.1 102.8" +
  "C53.6 104.7 53.5 105.5 54 107.3C54.5 109 55.7 112.1 56.2 113.4" +
  "C56.8 114.7 56.9 114.5 57.5 114.9C58.2 115.3 59.4 115.4 60.2 115.8" +
  "C61 116.3 61.7 116.7 62.5 117.3C63.2 118 64 119.1 64.7 119.9" +
  "C65.5 120.6 66.3 121 66.8 121.5C67.3 122.1 67.6 122.9 67.7 123.4" +
  "C67.8 123.8 67.7 123.8 67.6 124C67.5 124.2 67.3 124.6 67.1 124.7" +
  "C66.9 124.9 66.7 124.9 66.3 124.9C65.9 124.9 65 124.6 64.7 124.7" +
  "C64.3 124.7 64.2 124.9 64.1 125.1C64 125.3 63.9 125.4 63.8 125.8" +
  "C63.8 126.3 63.6 126 63.9 127.7C64.2 129.3 65.5 134 65.8 135.8" +
  "C66.1 137.6 65.9 138 65.8 138.6C65.7 139.3 65.7 139.4 65.4 139.7" +
  "C65 140.1 64.1 140.4 63.6 140.8C63.2 141.2 63 142.1 62.7 142.4" +
  "C62.4 142.7 62.6 142.8 61.8 142.8C61.1 142.8 59 142.7 58 142.3" +
  "C57.1 141.9 56.7 141 56 140.6C55.3 140.2 54.7 140.5 54.1 140" +
  "C53.5 139.4 53 138.8 52.4 137.3C51.8 135.7 50.9 132.1 50.4 130.7" +
  "C49.9 129.2 49.9 129.8 49.5 128.5C49.1 127.2 48.3 124.4 48.1 122.7" +
  "C47.8 121 48.2 119.5 48 118.2C47.8 117 47.5 116.3 47 115.2" +
  "C46.6 114.1 46.3 113.3 45.1 111.6C44 109.9 41.6 106.8 40.3 105" +
  "C39 103.1 38.1 101.8 37.3 100.3C36.4 98.8 35.8 97.4 35.2 96.2" +
  "C34.6 94.9 34.5 95.1 33.8 92.7C33.1 90.2 32.2 84.6 31.1 81.4" +
  "C30.1 78.2 28.3 75 27.5 73.6C26.8 72.2 27 73 26.7 72.9" +
  "C26.4 72.9 26.2 72.6 25.7 73.2C25.2 73.9 24.4 75.2 23.7 76.8" +
  "C23 78.4 22 81.2 21.5 82.9C21 84.6 20.9 85.1 20.7 86.9" +
  "C20.6 88.6 20.6 91.8 20.7 93.3C20.8 94.9 21.3 94.1 21.4 96.2" +
  "C21.5 98.2 21.2 103.2 21.4 105.5C21.6 107.7 22.4 108.5 22.7 109.6" +
  "C22.9 110.6 22.7 111 22.8 111.8C22.9 112.5 23.3 112.7 23.4 113.9" +
  "C23.5 115.1 23.1 116.8 23.4 119C23.8 121.3 25 125.8 25.3 127.5" +
  "C25.6 129.2 25.2 128 25.4 129C25.7 130 26.4 132.3 26.6 133.5" +
  "C26.8 134.6 26.6 135.1 26.7 136C26.8 136.8 27.2 137.6 27.3 138.4" +
  "C27.5 139.3 27.1 139.7 27.4 141.3C27.6 142.8 28.5 144.8 28.7 147.7" +
  "C28.9 150.7 28.9 156 28.7 159C28.4 162 27.6 164.1 27.3 165.6" +
  "C26.9 167.2 26.7 167.5 26.3 168.5C26 169.4 25.4 170.1 25 171.1" +
  "C24.6 172.1 24.2 172.6 24.1 174.3C23.9 175.9 24.2 179.3 24 180.9" +
  "C23.9 182.4 23.5 182.3 23.4 183.5C23.3 184.8 23.3 187 23.4 188.2" +
  "C23.5 189.4 23.9 189.7 24 190.8C24.1 192 23.9 193.9 24.1 195" +
  "C24.2 196.1 24.6 195.8 24.7 197.6C24.8 199.5 24.8 204.2 24.7 206.1" +
  "C24.6 207.9 24.2 207.6 24.1 208.7C23.9 209.9 24.2 211.6 24 212.7" +
  "C23.9 213.8 23.5 214.5 23.4 215.4C23.3 216.3 23.5 217.3 23.4 218.2" +
  "C23.3 219.1 22.8 218.8 22.7 220.8C22.6 222.9 22.8 228.5 22.7 230.6" +
  "C22.6 232.7 22.2 231.2 22.1 233.5C21.9 235.7 22 241.9 22.1 243.9" +
  "C22.1 245.9 22.2 244.8 22.4 245.4C22.7 246 23.1 247 23.7 247.7" +
  "C24.2 248.5 24.9 249.2 25.6 249.8C26.3 250.5 27 250.8 27.6 251.4" +
  "C28.2 252 28.8 253.1 29.1 253.7C29.4 254.2 29.3 254.4 29.3 254.7" +
  "C29.3 255 29.2 255.3 29.1 255.5C28.9 255.7 28.8 256 28.5 256.1" +
  "C28.2 256.3 29.3 256.4 27.5 256.5C25.7 256.5 19.8 256.7 17.7 256.4" +
  "C15.7 256.1 16 255.3 15.3 254.8C14.5 254.4 13.5 254.2 13 253.9" +
  "C12.5 253.6 12.4 253.4 12.1 253C11.9 252.6 11.8 252.4 11.7 251.7" +
  "C11.6 250.9 11.5 249.5 11.6 248.5C11.7 247.6 12.3 246.9 12.3 246.1" +
  "C12.3 245.2 11.7 244.2 11.6 243.4C11.5 242.6 11.5 242.2 11.6 241.4" +
  "C11.7 240.6 12.2 240.1 12.3 238.6C12.4 237.1 12.4 234 12.3 232.6" +
  "C12.1 231.2 11.7 231 11.6 230.1C11.5 229.3 11.7 228.4 11.5 227.6" +
  "C11.4 226.9 11.1 226.3 11 225.5C10.9 224.7 11 223.6 10.9 222.7" +
  "C10.8 221.8 10.4 221.1 10.3 220.2C10.2 219.2 10.8 219.2 10.2 217" +
  "C9.7 214.9 7.4 209.5 7 207.4C6.5 205.3 7.5 205.4 7.6 204.3" +
  "C7.7 203.2 7.5 201.8 7.6 200.8C7.8 199.8 8.2 199.4 8.3 198.3" +
  "C8.4 197.2 8.2 195.4 8.3 194.3C8.4 193.2 8.8 192.6 8.9 191.7" +
  "C9 190.8 9.1 190.3 8.9 188.8C8.7 187.4 7.9 184.2 7.7 182.7" +
  "C7.5 181.2 7.9 181.6 7.6 179.9C7.2 178.2 6 174.4 5.7 172.8" +
  "C5.4 171.2 5.7 171.1 5.6 170.3C5.5 169.5 5.1 168.6 5 167.8" +
  "C4.9 167 5.1 166.4 5 165.6C4.9 164.9 4.4 163.9 4.3 163.2" +
  "C4.2 162.4 4.5 162.4 4.3 161C4.1 159.6 3.3 156.4 3 154.9" +
  "C2.8 153.4 3 152.9 2.9 152C2.8 151.2 2.4 152.6 2.3 149.9" +
  "C2.2 147.2 2.4 138.4 2.3 135.8C2.2 133.2 2 134.8 1.7 134.5" +
  "C1.5 134.2 1 134 0.7 133.9C0.4 133.8 0.1 133.9 0 133.9Z";

// Face, hand and foot shading: black or white at low opacity, so it suits every colour scheme.
// Styled by attributes, not classes: the left half is a mirrored `<use>`, and page CSS selectors
// don't reach inside it.
const LOOK = {
  dk: 'fill="#000" opacity=".16"',
  hl: 'fill="#fff" opacity=".13"',
  ln: 'fill="none" stroke="#000" stroke-width=".35" stroke-linecap="round" opacity=".35"',
} as const;
type Look = keyof typeof LOOK;
interface Detail {
  look: Look;
  markup: string;
  /** The same shape as path data. */
  d: string;
}
const E = (look: Look, cx: number, cy: number, rx: number, ry: number): Detail => ({
  look,
  markup: `<ellipse ${LOOK[look]} cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`,
  d: ellipsePath(cx, cy, rx, ry),
});
const P = (look: Look, d: string): Detail => ({
  look,
  markup: `<path ${LOOK[look]} d="${d}"/>`,
  d,
});

/** An ellipse as four curves, so it can be moved and mirrored like every other shape. */
function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const kx = rx * 0.5523;
  const ky = ry * 0.5523;
  return [
    `M${cx - rx} ${cy}`,
    `C${cx - rx} ${cy - ky} ${cx - kx} ${cy - ry} ${cx} ${cy - ry}`,
    `C${cx + kx} ${cy - ry} ${cx + rx} ${cy - ky} ${cx + rx} ${cy}`,
    `C${cx + rx} ${cy + ky} ${cx + kx} ${cy + ry} ${cx} ${cy + ry}`,
    `C${cx - kx} ${cy + ry} ${cx - rx} ${cy + ky} ${cx - rx} ${cy}Z`,
  ].join("");
}

const FACE = [
  E("dk", 9, 11, 1.8, 3.2),
  E("dk", 4.4, 15.4, 2.1, 1.05),
  E("dk", 4.4, 15.5, 1, 0.42),
  P("hl", "M1.5 13 C3.5 12.2 6 12.2 8 13.2 C6 12.9 3.5 13 1.5 13.7Z"),
  P("hl", "M0 14 L0.6 14 C0.8 16 1 18 1.2 19.4 L0 19.8Z"),
  P("dk", "M1.2 16 C1.6 17.5 2.3 19 2.9 20.2 C2.2 20.4 1.7 20 1.5 19.6 C1.3 18 1.2 17 1.2 16Z"),
  E("dk", 1.5, 20.7, 1.1, 0.55),
  E("hl", 6.6, 18, 2.2, 1.2),
  P("dk", "M6 20 C8 21 8.6 24 7.6 26.3 C6.8 24 6.2 22 6 20Z"),
  E("dk", 1.6, 24.2, 1.9, 0.45),
  E("hl", 1.4, 25.4, 1.6, 0.5),
  P("ln", "M0 24.7 C1.5 24.9 2.8 24.6 3.7 24.1"),
  E("hl", 1, 28.2, 1.6, 1.1),
  P("dk", "M5 26 C6.5 27.5 7.5 29 8 31 C6 30.5 4 29.7 2.5 29.5 C3.5 28.5 4.3 27.3 5 26Z"),
  P("dk", "M2 30.2 C4 30.8 6 31.2 7.5 31.6 L7.5 33 C5 32.6 3 32.1 1.5 31.6Z"),
  E("dk", 12.4, 16.6, 0.9, 2.2),
];
const BACK_HEAD = [
  E("dk", 2, 17, 7, 2.6),
  E("dk", 12, 16.8, 1, 2.4),
  E("hl", 11.2, 16, 0.5, 1.8),
  P("dk", "M1.4 21 C2 25 2.5 28 3 31 L2 31 C1.6 28 1.2 25 1 21Z"),
];
const KNUCKLES: readonly (readonly [number, number])[] = [
  [51.5, 131],
  [55, 131.5],
  [58.6, 131.3],
  [62, 130.8],
];
const FINGERS = [
  "M53.2 131.5 C53.6 135 53.9 138 54.1 140.5",
  "M56.8 132 C57.2 136 57.4 139.5 57.5 142.5",
  "M60.2 131.5 C60.6 135 60.9 138.5 61 141",
  "M57.5 123.5 C60 124.5 62.5 125 65 125",
];
const PALM = [
  P("hl", "M45.5 114 C48 113 51 112.6 53.5 113.5 L54 115.5 C51.5 115 48.5 115.3 46.3 116.4Z"),
  P("dk", "M50 119.5 C54 118.5 58 119.5 61 121.5 C58 122 54 121.5 50 121Z"),
  E("hl", 54.5, 126, 3.5, 3),
  P("ln", "M50.5 128.5 C53.5 129.3 57 129.3 60.5 128.5"),
  ...FINGERS.map((f) => P("ln", f)),
];
const DORSUM = [
  P("hl", "M45.5 114 C48 113 51 112.6 53.5 113.5 L54 115.5 C51.5 115 48.5 115.3 46.3 116.4Z"),
  P("ln", "M49 119 C51 124 52 128 52 131"),
  P("ln", "M52 119 C54 124 55 128 55.5 131"),
  P("ln", "M55 119.5 C57 124 58 128 58.8 131"),
  P("ln", "M58 120.5 C60 124.5 61.3 128 62 131"),
  ...KNUCKLES.map(([x, y]) => E("hl", x, y, 1.2, 0.8)),
  ...FINGERS.map((f) => P("ln", f)),
];
const FOOT_FRONT = [
  E("hl", 15.5, 241, 3, 1.6),
  P("dk", "M11 247 C12.5 249 14 252 15.5 255.5 L12 255.5 C11.2 253 11 250 11 247Z"),
  E("hl", 17, 248.5, 2.5, 3),
  P("dk", "M22 247 C24 249.5 25.5 252 26 254.5 L24 254 C23.5 251.5 22.8 249 22 247Z"),
  P("ln", "M16.5 253.5 L17 256"),
  P("ln", "M19 253 L19.6 256"),
  P("ln", "M21.3 252.6 L22 255.8"),
];
const FOOT_BACK = [
  P("hl", "M15 236 C15.5 241 15.8 245 16 249 L14.5 249 C14.5 245 14.5 241 15 236Z"),
  E("dk", 19.5, 244.5, 1, 1.4),
  P("dk", "M11.5 251 C15 252.3 20 252.3 25.5 251 L26 256 L12 256Z"),
];

type View = "front" | "back";
const VIEWS: Record<
  View,
  { regions: readonly Region[]; outline: string; detail: readonly Detail[] }
> = {
  front: {
    regions: FRONT,
    outline: OUTLINE_FRONT,
    detail: [...FACE, ...PALM, ...FOOT_FRONT],
  },
  back: {
    regions: BACK,
    outline: OUTLINE_BACK,
    detail: [...BACK_HEAD, ...DORSUM, ...FOOT_BACK],
  },
};

// Muscle-fibre texture: fine lines along each muscle (fanning out for chest, lats, traps and
// glutes), clipped to the muscle. Drawn once per view, then reused.
const FAN: Record<View, Partial<Record<Muscle, readonly [number, number]>>> = {
  front: { chest: [25.5, 57] },
  back: { lats: [25, 65], traps: [25, 42.5], glutes: [26, 140] },
};
const FIBRE_ANGLE: Partial<Record<Muscle, number>> = { abs: Math.PI / 2, obliques: 2.05 };
const SPACING = 0.6;
const r2 = (v: number) => Math.round(v * 100) / 100;

function points(d: string): [number, number][] {
  const n = (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
  const pts: [number, number][] = [];
  for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i]!, n[i + 1]!]);
  return pts;
}

/** Fibre lines alternate dark and light, which reads as muscle tissue on any colour. */
interface Lines {
  dark: string[];
  light: string[];
}
function line(to: Lines, k: number, ...[x0, y0, qx, qy, x1, y1]: number[]) {
  to[k % 2 ? "dark" : "light"].push(
    `M${r2(x0!)} ${r2(y0!)}Q${r2(qx!)} ${r2(qy!)} ${r2(x1!)} ${r2(y1!)}`,
  );
}
const strokes = (lines: string[]) => lines.map((d) => `<path d="${d}"/>`).join("");
function group({ dark, light }: Lines): string {
  return `<g stroke="#000" stroke-opacity=".2">${strokes(dark)}</g><g stroke="#fff" stroke-opacity=".16">${strokes(light)}</g>`;
}

/** Spindle-shaped fibres along the shape's long axis. */
function spindle(muscle: Muscle | null, d: string): Lines {
  const pts = points(d);
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const [x, y] of pts) {
    sxx += (x - cx) ** 2;
    syy += (y - cy) ** 2;
    sxy += (x - cx) * (y - cy);
  }
  const angle = (muscle && FIBRE_ANGLE[muscle]) ?? 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ax = Math.cos(angle);
  const ay = Math.sin(angle);
  let len = 0;
  let wid = 0;
  for (const [x, y] of pts) {
    len = Math.max(len, Math.abs((x - cx) * ax + (y - cy) * ay));
    wid = Math.max(wid, Math.abs(-(x - cx) * ay + (y - cy) * ax));
  }
  len *= 1.15;
  wid *= 1.1;
  const count = Math.max(3, Math.round((2 * wid) / SPACING));
  const out: Lines = { dark: [], light: [] };
  for (let k = 0; k <= count; k++) {
    const u = -1 + (2 * k) / count;
    const at = (t: number): [number, number] => {
      const w = u * wid * (1 - 0.5 * t * t);
      return [cx + ax * t * len - ay * w, cy + ay * t * len + ax * w];
    };
    const [x0, y0] = at(-1);
    const [x1, y1] = at(0);
    const [x2, y2] = at(1);
    line(out, k, x0, y0, 2 * x1 - (x0 + x2) / 2, 2 * y1 - (y0 + y2) / 2, x2, y2);
  }
  return out;
}

/** Fibres fanning out from where the muscle attaches. */
function fan(d: string, [ox, oy]: readonly [number, number]): Lines {
  const pts = points(d);
  const raw = pts.map(([x, y]) => Math.atan2(y - oy, x - ox));
  const wraps = Math.max(...raw) - Math.min(...raw) > Math.PI;
  const angles = wraps ? raw.map((a) => (a < 0 ? a + 2 * Math.PI : a)) : raw;
  const a0 = Math.min(...angles);
  const a1 = Math.max(...angles);
  const radius = 1.05 * Math.max(...pts.map(([x, y]) => Math.hypot(x - ox, y - oy)));
  const count = Math.max(4, Math.round(((a1 - a0) * radius * 0.75) / SPACING));
  const out: Lines = { dark: [], light: [] };
  for (let k = 0; k <= count; k++) {
    const a = a0 + ((a1 - a0) * k) / count;
    const ex = ox + Math.cos(a) * radius;
    const ey = oy + Math.sin(a) * radius;
    const bow = radius * 0.04;
    line(
      out,
      k,
      ox,
      oy,
      (ox + ex) / 2 - Math.sin(a) * bow,
      (oy + ey) / 2 + Math.cos(a) * bow,
      ex,
      ey,
    );
  }
  return out;
}

const fibreCache = new Map<View, Lines[]>();
function fibres(view: View): Lines[] {
  let cached = fibreCache.get(view);
  if (!cached) {
    cached = VIEWS[view].regions.map(([m, d]) => {
      const origin = m ? FAN[view][m] : undefined;
      return origin ? fan(d, origin) : spindle(m, d);
    });
    fibreCache.set(view, cached);
  }
  return cached;
}

/**
 * An id prefix safe inside `url(#...)`, from any string (such as React's `useId`). The id keeps
 * only letters, digits and `_`, and a `-` ends it, so two prefixes can never run into each other.
 */
function safeId(id: string): string {
  return `mm${id.replace(/[^A-Za-z0-9_]/g, "")}-`;
}

export interface MuscleMapOptions {
  /**
   * Prefix for the element, filter and clip-path ids. In the app, pass one unique per SVG (such
   * as React's `useId`); the default "" suits only a standalone SVG file.
   */
  id?: string;
  /**
   * Soft edge shading on the muscles, and face, hand and foot detail. On by default; turn it off
   * for small list thumbnails, where it can't be seen and costs a filter per layer.
   */
  shade?: boolean;
  /** Draw muscle-fibre texture. For diagrams about 200 px wide or more; too fine below. */
  texture?: boolean;
}

/** The `<defs>` an SVG needs once for figures drawn with the same options. */
export function muscleMapDefs({
  id = "",
  shade = true,
  texture = false,
}: MuscleMapOptions = {}): string {
  const p = safeId(id);
  const clips = texture
    ? (["front", "back"] as const)
        .map((view) =>
          VIEWS[view].regions
            .map(([, d], i) => `<clipPath id="${p}${view[0]}${i}"><path d="${d}"/></clipPath>`)
            .join(""),
        )
        .join("")
    : "";
  if (!shade && !clips) return "";
  return [
    "<defs>",
    ...(shade
      ? [
          // Darkens each muscle softly towards its edges (lower right more), like soft light from the
          // upper left. It multiplies the fill, so every colour keeps its hue.
          `<filter id="${p}tone" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">`,
          `<feGaussianBlur in="SourceAlpha" stdDeviation="1.1" result="b"/>`,
          `<feOffset in="b" dx="-.35" dy="-.35" result="o"/>`,
          `<feColorMatrix in="o" type="matrix" values="0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 1" result="g"/>`,
          `<feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1=".5" k2=".5" k3="0" k4="0" result="m"/>`,
          `<feComposite in="m" in2="SourceAlpha" operator="in"/>`,
          "</filter>",
          `<filter id="${p}soft"><feGaussianBlur stdDeviation=".35"/></filter>`,
        ]
      : []),
    clips,
    "</defs>",
  ].join("");
}

/** The right half, then the left half as a mirrored `<use>` of it (half the markup). */
function mirror(shapes: string, id: string): string {
  return `<g id="${id}">${shapes}</g><use href="#${id}" transform="scale(-1 1)"/>`;
}

function figure(
  x: number,
  y: number,
  view: View,
  primary: ReadonlySet<Muscle>,
  secondary: ReadonlySet<Muscle>,
  p: string,
  { shade, texture }: Required<Pick<MuscleMapOptions, "shade" | "texture">>,
): string {
  const { regions, outline, detail } = VIEWS[view];
  const v = `${p}${view[0]}`;
  const cls = (m: Muscle | null) =>
    m === null ? "n" : primary.has(m) ? "p" : secondary.has(m) ? "s" : "i";
  const layers = { n: "", i: "", s: "", p: "" };
  for (const [m, d] of regions) layers[cls(m)] += `<path d="${d}"/>`;
  const tone = shade ? ` filter="url(#${p}tone)"` : "";
  const fibreLayer = texture
    ? `<g class="t" fill="none" stroke-width=".2">${mirror(
        fibres(view)
          .map((lines, i) => `<g clip-path="url(#${v}${i})">${group(lines)}</g>`)
          .join(""),
        `${v}t`,
      )}</g>`
    : "";
  return [
    `<g transform="translate(${x} ${y})">`,
    `<g class="b">${mirror(`<path d="${outline}"/>`, `${v}b`)}</g>`,
    ...(["n", "i", "s", "p"] as const).map((c) =>
      layers[c] ? `<g class="${c}"${tone}>${mirror(layers[c], `${v}${c}`)}</g>` : "",
    ),
    fibreLayer,
    shade
      ? `<g class="d" filter="url(#${p}soft)">${mirror(detail.map(({ markup }) => markup).join(""), `${v}d`)}</g>`
      : "",
    `</g>`,
  ].join("");
}

export type MuscleMapLayout = "wide" | "compact";

/** The viewBox for the `compact` layout: 4:3, the two figures filling its height. */
export const MUSCLE_MAP_COMPACT_VIEWBOX = "20 0 360 270";

const LAYOUTS: Record<MuscleMapLayout, { front: number; back: number; y: number }> = {
  wide: { front: 110, back: 290, y: 22 },
  compact: { front: 130, back: 270, y: 7 },
};

export type MuscleMapSide = "front" | "back";
const SIDES: readonly MuscleMapSide[] = ["front", "back"];

/** How much of the `compact` layout one body takes, hand tip to hand tip and head to soles. */
export const MUSCLE_MAP_SIDE = { width: 145, height: 268 };
/** The `compact` layout cropped close to the front or the back, in an SVG of its own. */
export const MUSCLE_MAP_SIDE_VIEWBOX: Record<MuscleMapSide, string> = {
  front: `55 0 ${MUSCLE_MAP_SIDE.width} ${MUSCLE_MAP_SIDE.height}`,
  back: `200 0 ${MUSCLE_MAP_SIDE.width} ${MUSCLE_MAP_SIDE.height}`,
};

export interface MuscleMapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where one body of a drawn figure is on the screen, as the box its `MUSCLE_MAP_SIDE_VIEWBOX` would
 * fill there. `box` is the SVG's own place, `viewBox` what it shows, centered as SVG does. Lets a
 * body grow out of a small figure and shrink back into it, whichever layout that one has.
 */
export function muscleMapSideBox(
  side: MuscleMapSide,
  box: MuscleMapBox,
  viewBox: string = MUSCLE_MAP_COMPACT_VIEWBOX,
  layout: MuscleMapLayout = "compact",
): MuscleMapBox {
  const [vx, vy, vw, vh] = viewBox.split(" ").map(Number) as [number, number, number, number];
  const [cropX, cropY] = MUSCLE_MAP_SIDE_VIEWBOX[side].split(" ").map(Number) as [number, number];
  const unit = Math.min(box.width / vw, box.height / vh);
  const { [side]: at, y } = LAYOUTS[layout];
  const { [side]: compactAt, y: compactY } = LAYOUTS.compact;
  return {
    x: box.x + (box.width - unit * vw) / 2 + unit * (cropX + at - compactAt - vx),
    y: box.y + (box.height - unit * vh) / 2 + unit * (cropY + y - compactY - vy),
    width: unit * MUSCLE_MAP_SIDE.width,
    height: unit * MUSCLE_MAP_SIDE.height,
  };
}

/**
 * The two figures (front, then back) as SVG markup, coloured by the classes above. Put
 * `muscleMapDefs` with the same options in the same SVG.
 */
export function muscleMapFigures(
  primary: readonly Muscle[],
  secondary: readonly Muscle[],
  layout: MuscleMapLayout = "wide",
  { id = "", shade = true, texture = false }: MuscleMapOptions = {},
): [front: string, back: string] {
  const ps = new Set(primary);
  const ss = new Set(secondary);
  const { front, back, y } = LAYOUTS[layout];
  const p = safeId(id);
  return [
    figure(front, y, "front", ps, ss, p, { shade, texture }),
    figure(back, y, "back", ps, ss, p, { shade, texture }),
  ];
}

/**
 * Path data moved to x, with its mirrored left half after it. Works because every shape here uses
 * only absolute M, L, C, Q and Z, so its numbers are x and y in turn.
 */
function bothHalves(d: string, x: number, y: number): string {
  const half = (side: 1 | -1) => {
    let i = 0;
    return d.replace(/-?\d*\.?\d+/g, (n) => String(r2(i++ % 2 ? y + +n : x + side * +n)));
  };
  return half(1) + half(-1);
}

/** Path data for a renderer without SVG markup, such as React Native: one path per color. */
export interface MuscleMapPaths {
  body: string;
  /** Muscles that aren't worked, and the anatomy between them. */
  idle: string;
  secondary: string;
  primary: string;
}

const placed = new Map<View, { body: string; regions: [Muscle | null, string][] }>();
function place(view: View) {
  let cached = placed.get(view);
  if (!cached) {
    const { regions, outline } = VIEWS[view];
    const { [view]: x, y } = LAYOUTS.compact;
    cached = {
      body: bothHalves(outline, x, y),
      regions: regions.map(([m, d]) => [m, bothHalves(d, x, y)]),
    };
    placed.set(view, cached);
  }
  return cached;
}

/** The figures in the `compact` layout, front and back, with every shape of a color in one path. */
export function muscleMapPaths(
  primary: readonly Muscle[],
  secondary: readonly Muscle[],
  sides: readonly MuscleMapSide[] = SIDES,
): MuscleMapPaths {
  const paths: MuscleMapPaths = { body: "", idle: "", secondary: "", primary: "" };
  for (const view of sides) {
    const { body, regions } = place(view);
    paths.body += body;
    for (const [m, d] of regions) {
      paths[
        m !== null && primary.includes(m)
          ? "primary"
          : m !== null && secondary.includes(m)
            ? "secondary"
            : "idle"
      ] += d;
    }
  }
  return paths;
}

/** Face, hand and foot shading to draw over `muscleMapPaths` where the figure is large. */
export function muscleMapDetail(sides: readonly MuscleMapSide[] = SIDES): {
  dark: string;
  light: string;
  lines: string;
} {
  const paths: Record<Look, string> = { dk: "", hl: "", ln: "" };
  for (const view of sides) {
    const { [view]: x, y } = LAYOUTS.compact;
    for (const { look, d } of VIEWS[view].detail) paths[look] += bothHalves(d, x, y);
  }
  return { dark: paths.dk, light: paths.hl, lines: paths.ln };
}

/**
 * Muscle-fibre texture to draw over `muscleMapPaths` where the figure is about 200 px wide or more:
 * for each muscle, its dark and light lines and the shape to clip them to.
 */
export function muscleMapFibres(
  sides: readonly MuscleMapSide[] = SIDES,
): { clip: string; dark: string; light: string }[] {
  return sides.flatMap((view) => {
    const { [view]: x, y } = LAYOUTS.compact;
    const { regions } = place(view);
    return fibres(view).map(({ dark, light }, i) => ({
      clip: regions[i]![1],
      dark: bothHalves(dark.join(""), x, y),
      light: bothHalves(light.join(""), x, y),
    }));
  });
}
