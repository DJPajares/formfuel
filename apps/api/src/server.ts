// API entrypoint. esbuild bundles it into dist/server.mjs, which api/index.mjs serves on Vercel.
// Export the app itself, not a wrapper, so its notFound and onError handlers apply.
import { waitUntil } from "@vercel/functions";
import { Hono } from "hono";
import { createApp, parseOrigins } from "./create-app";
import { authFromEnv } from "./deps";
import { expoPush } from "./push";

const webOrigins = parseOrigins(process.env.WEB_ORIGIN);
if (webOrigins.length === 0) {
  console.warn(
    "WEB_ORIGIN is not set: browsers will be blocked by CORS (see docs/environment.md).",
  );
}

const app = createApp({
  webOrigins,
  auth: authFromEnv(),
  push: expoPush(),
  background: waitUntil,
});

// Guards against exporting a wrapper instead of the Hono app.
if (!(app instanceof Hono)) throw new Error("The API app must be a Hono instance.");

export default app;
