// Vercel entrypoint (zero-config Node backend). Vercel detects Hono from this file's `hono` import
// and serves the default export. Export the app itself, not a wrapper, so its notFound and
// onError handlers apply.
import { Hono } from "hono";
import { createApp, parseOrigins } from "./create-app";

const webOrigins = parseOrigins(process.env.WEB_ORIGIN);
if (webOrigins.length === 0) {
  console.warn(
    "WEB_ORIGIN is not set: browsers will be blocked by CORS (see docs/environment.md).",
  );
}

const app = createApp({ webOrigins });

// Guards the framework import Vercel relies on for detection.
if (!(app instanceof Hono)) throw new Error("The API app must be a Hono instance.");

export default app;
