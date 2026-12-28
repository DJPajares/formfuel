// Prisma 8 can't read a partial `@@unique(..., where: ...)`, so it gets a copy of the schema without
// those lines. The indexes stay in the database and still refuse duplicates; queries don't need them.
// Goes away once Prisma 8 runs the migrations too (ADR 0005).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const source = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
const outDir = new URL("../src/generated/prisma8/", import.meta.url);
mkdirSync(outDir, { recursive: true });
writeFileSync(
  new URL("schema.prisma", outDir),
  source.replace(/^\s*@@unique\(.*\bwhere: raw\(.*\n/gm, ""),
);
