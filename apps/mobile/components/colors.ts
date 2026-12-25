import { useCSSVariable } from "uniwind";

const NAMES = [
  "background",
  "surface",
  "surface-raised",
  "border",
  "foreground",
  "muted-foreground",
  "primary",
  "primary-foreground",
  "secondary-foreground",
  "success",
  "warning",
  "danger",
  "energy-foreground",
  "energy-ink",
  "pr",
  "muscle-primary",
  "muscle-secondary",
  "muscle-body",
  "muscle-idle",
  "muscle-groove",
] as const;

type Name = (typeof NAMES)[number];

/** The brand colors as values, for the parts that take a color instead of a class. */
export function useColors(): Record<Name, string> {
  const values = useCSSVariable(NAMES.map((name) => `--color-${name}`));
  return Object.fromEntries(NAMES.map((name, i) => [name, String(values[i])])) as Record<
    Name,
    string
  >;
}
