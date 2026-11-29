import { createApiClient } from "@formfuel/api/client";

/** Base URL of the FormFuel API (docs/environment.md). */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const api = createApiClient(API_URL);
