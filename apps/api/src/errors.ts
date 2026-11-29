import { HTTPException } from "hono/http-exception";

/** The one JSON error shape every API failure uses: `{ error: { code, message } }`. */
export type ApiErrorCode =
  "validation_error" | "unauthorized" | "forbidden" | "not_found" | "internal_error" | "http_error";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}

export function errorBody(code: ApiErrorCode, message: string): ApiErrorBody {
  return { error: { code, message } };
}

/** 401 with `WWW-Authenticate: Bearer`, for a missing, invalid or expired access token. */
export function unauthorized(): HTTPException {
  const res = new Response(null, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  return new HTTPException(401, { message: "Sign in to continue.", res });
}

/** 403 for a signed-in user who may not touch this data. */
export function forbidden(): HTTPException {
  return new HTTPException(403, { message: "You don't have access to this." });
}
