import { useCSSVariable } from "uniwind";

const NAMES = [
  "background",
  "surface",
  "surface-raised",
  "card",
  "border",
  "foreground",
  "muted-foreground",
  "primary",
  "primary-foreground",
  "secondary-foreground",
  "coach",
  "coach-foreground",
  "success",
  "warning",
  "danger",
  "energy",
  "energy-foreground",
  "energy-ink",
  "pr",
  "muscle-primary",
  "muscle-secondary",
  "muscle-body",
  "muscle-idle",
  "muscle-groove",
] as const;

export type Color = (typeof NAMES)[number];

/** The brand colors as values, for the parts that take a color instead of a class. */
export function useColors(): Record<Color, string> {
  const values = useCSSVariable(NAMES.map((name) => `--color-${name}`));
  return Object.fromEntries(NAMES.map((name, i) => [name, String(values[i])])) as Record<
    Color,
    string
  >;
}
