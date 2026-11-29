/**
 * Where each seeded exercise's image lives in the `formfuel-exercise-images` bucket. The files are
 * drawn by `pnpm --filter @formfuel/db images` into prisma/seed/images/.
 */
export function exerciseImagePath(slug: string): string {
  return `${slug}.svg`;
}
