import { HTTPException } from "hono/http-exception";

/** The one JSON error shape every API failure uses: `{ error: { code, message } }`. */
export type ApiErrorCode =
  | "validation_error"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "internal_error"
  | "http_error"
  // Invites (PRD §14): the link was used, expired or never existed; the client already has a
  // coach; a coach opened their own link.
  | "invite_unavailable"
  | "already_coached"
  | "own_invite"
  // Coach plans (PRD §14.3): the coach has as many clients as their plan allows.
  | "client_limit"
  // A client picked a plan to train with that isn't one of their coaches' (or solo is off).
  | "not_your_coach"
  // Assignments (PRD §8): a concurrent assignment for the same client won.
  | "assignment_conflict"
  | "block_unfit"
  | "program_full"
  | "block_too_short"
  | "calendar_full"
  // Nutrition (PRD §12.3): a coach already keeps the most meal picks for the client.
  | "too_many_picks"
  // Gyms (2026-12-12): the most a person can have, or one with the same name.
  | "too_many_gyms"
  | "gym_exists"
  // Exercises (PRD §7.1): a plan or logged set still uses the custom exercise.
  | "exercise_in_use"
  // Schedule (PRD §8.3): the plan isn't on the calendar, or the workout is already done.
  | "not_calendar"
  | "scheduled_done"
  // A client's calendar is edited one session at a time; one the client started stays as it is.
  | "calendar_plan"
  | "schedule_changed"
  | "session_locked";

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
