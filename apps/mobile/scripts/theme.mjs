// Writes theme.css from the web app's brand tokens, so both apps use the same colors. The web keeps
// them as `--name` under :root (dark) and :root[data-theme="light"]; Uniwind wants `--color-name`
// per theme. `--check` fails when theme.css is out of date.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const source = readFileSync(path("../../web/app/globals.css"), "utf8").replace(/\/\*.*?\*\//gs, "");

/** The `--name: value` pairs of the first block that starts with `selector`. */
function block(selector) {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block in globals.css`);
  const body = source.slice(source.indexOf("{", start) + 1, source.indexOf("}", start));
  return new Map([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const colors = [...block("@theme inline")].filter(([name]) => name.startsWith("color-"));
const dark = block(":root");
const light = new Map([...dark, ...block(':root[data-theme="light"]')]);

function variant(name, values) {
  const lines = colors.map(([color, value]) => {
    const resolved = values.get(value.match(/^var\(--([\w-]+)\)$/)?.[1] ?? "");
    if (!resolved) throw new Error(`No ${name} value for --${color}`);
    return `      --${color}: ${resolved};`;
  });
  return `    @variant ${name} {\n${lines.join("\n")}\n    }`;
}

const css = `/* Generated from apps/web/app/globals.css by \`pnpm --filter @formfuel/mobile theme\`. */
@layer theme {
  :root {
${variant("dark", dark)}

${variant("light", light)}
  }
}
`;

const target = path("../theme.css");
if (!process.argv.includes("--check")) {
  writeFileSync(target, css);
} else if (readFileSync(target, "utf8") !== css) {
  console.error("theme.css is out of date: run `pnpm --filter @formfuel/mobile theme`.");
  process.exit(1);
}
