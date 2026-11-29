import { hc } from "hono/client";
import type { AppType } from "./create-app";

/** Typed API client for the web app. Route types come from the API, so no code generation. */
export function createApiClient(baseUrl: string, init?: Parameters<typeof hc>[1]) {
  return hc<AppType>(baseUrl, init);
}

export type ApiClient = ReturnType<typeof createApiClient>;
