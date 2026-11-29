// Serves the bundled service worker at /serwist/sw.js (Serwist's Turbopack integration).
import { createSerwistRoute } from "@serwist/turbopack";

const route = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
});

// Cache Components rejects the `dynamic`/`dynamicParams`/`revalidate` segment config that
// createSerwistRoute also returns, so only the handler and the static params are exported.
export const { generateStaticParams, GET } = route;
