/** The one JSON error shape every API failure uses: `{ error: { code, message } }`. */
export type ApiErrorCode = "validation_error" | "not_found" | "internal_error" | "http_error";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}

export function errorBody(code: ApiErrorCode, message: string): ApiErrorBody {
  return { error: { code, message } };
}
