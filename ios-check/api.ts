import { serve } from "../apps/api/node_modules/@hono/node-server";
import { createApp } from "../apps/api/src/create-app";
import { authFromEnv } from "../apps/api/src/deps";
serve({ fetch: createApp({ webOrigins: ["http://localhost:3000"], auth: authFromEnv() }).fetch, port: 4000 });
