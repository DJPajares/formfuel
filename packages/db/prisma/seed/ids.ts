import { createHash } from "node:crypto";

/**
 * A seeded exercise's fixed id, derived from its slug, so adding, moving or removing an entry
 * never changes another exercise's id (that would rewrite plans and logged history pointing at
 * it). UUIDv7-shaped, with group `0e` for library exercises.
 */
export function exerciseIdFor(slug: string): string {
  const tail = createHash("sha256").update(slug).digest("hex").slice(0, 12);
  return `0193a8f0-0e00-7000-8000-${tail}`;
}
