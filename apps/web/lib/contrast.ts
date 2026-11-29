/** WCAG 2.2 contrast for `oklch(L C H)` colors, used to check the theme tokens. */

type Rgb = [number, number, number];

const clip = (x: number) => Math.min(1, Math.max(0, x));

/** Parses `oklch(0.86 0.19 128)` (no alpha) into its L, C, H numbers. */
export function parseOklch(value: string): [number, number, number] {
  const match = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\)$/.exec(value.trim());
  if (!match) throw new Error(`Not an opaque oklch() color: ${value}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** OKLCH to linear sRGB (Björn Ottosson's OKLab matrices), clipped to the sRGB gamut. */
function toLinearSrgb([l, c, h]: [number, number, number]): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clip(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1),
    clip(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1),
    clip(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1),
  ];
}

function luminance(value: string): number {
  const [r, g, b] = toLinearSrgb(parseOklch(value));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio between two colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
