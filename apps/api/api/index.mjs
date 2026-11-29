// Vercel Function entry. `pnpm build` bundles src/server.ts into dist/server.mjs with esbuild, so
// Vercel serves plain JavaScript and doesn't type-check with its own TypeScript setup (which can't
// resolve the Node types under TypeScript 7). `pnpm typecheck` in CI does the type checking.
// The Hono app's `fetch` is the Web handler; vercel.json rewrites every path here.
export { default } from "../dist/server.mjs";
