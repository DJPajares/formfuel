// Local development server on port 4000 (`pnpm dev`).
import { serve } from "@hono/node-server";
import { createApp, parseOrigins } from "./create-app";

const port = Number(process.env.API_PORT ?? 4000);
const webOrigins = parseOrigins(process.env.WEB_ORIGIN ?? "http://localhost:3000");

serve({ fetch: createApp({ webOrigins }).fetch, port }, (info) => {
  console.info(`FormFuel API on http://localhost:${info.port} (docs at /docs)`);
});
