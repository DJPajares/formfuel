// Local development server on port 4000 (`pnpm dev`).
import { serve } from "@hono/node-server";
import { createApp, parseOrigins } from "./create-app";
import { servicesFromEnv, tokenVerifierFromEnv } from "./deps";

const port = 4000;
// `||`, not `??`: a copied `.env.example` sets WEB_ORIGIN to an empty string.
const webOrigins = parseOrigins(process.env.WEB_ORIGIN || "http://localhost:3000");

serve(
  {
    fetch: createApp({
      webOrigins,
      verifyToken: tokenVerifierFromEnv(),
      services: servicesFromEnv(),
    }).fetch,
    port,
  },
  (info) => {
    console.info(`FormFuel API on http://localhost:${info.port} (docs at /docs)`);
  },
);
