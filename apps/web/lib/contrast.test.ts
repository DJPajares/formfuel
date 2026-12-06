import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");

/** Reads the `--name: value;` declarations of the first `:root {}` block after `marker`. */
function tokens(marker: string): Record<string, string> {
  const from = css.indexOf(marker);
  const start = css.indexOf(":root {", from);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]!.trim()]),
  );
}

const dark = tokens("");
const themes = { dark, light: { ...dark, ...tokens("@media (prefers-color-scheme: light)") } };
const surfaces = ["background", "surface", "surface-raised"];

/** Text: 4.5:1 on every surface (WCAG 1.4.3). */
const text = [
  "foreground",
  "muted-foreground",
  "set-warmup",
  "set-working",
  "set-drop",
  "section-cardio",
  "pr",
  "danger",
  "success",
  "warning",
];
/** Controls and graphics: 3:1 on every surface (WCAG 1.4.11). */
const nonText = ["primary", "input", "ring", "muscle-primary", "muscle-secondary"];

describe.each(Object.entries(themes))("%s theme", (_name, t) => {
  it.each(text.flatMap((fg) => surfaces.map((bg) => [fg, bg])))("%s on %s is AA text", (fg, bg) => {
    expect(contrastRatio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(nonText.flatMap((fg) => surfaces.map((bg) => [fg, bg])))(
    "%s on %s is AA non-text",
    (fg, bg) => {
      expect(contrastRatio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3);
    },
  );

  /** On the body diagram the muscle fills sit on the figure, not the page. */
  it.each(["muscle-primary", "muscle-secondary"])("%s on muscle-body is AA non-text", (fg) => {
    expect(contrastRatio(t[fg]!, t["muscle-body"]!)).toBeGreaterThanOrEqual(3);
  });

  it("primary-foreground on primary is AA text", () => {
    expect(contrastRatio(t["primary-foreground"]!, t.primary!)).toBeGreaterThanOrEqual(4.5);
  });
});
