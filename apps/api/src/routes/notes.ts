import { createRoute, z } from "@hono/zod-openapi";
import { CLIENT_NOTE_KINDS, CLIENT_NOTE_SUBJECTS, NOTE_LIMITS } from "@formfuel/shared";
import { requireActiveCoachOf, requirePlanAuthority } from "../auth/access";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { NoteReply, NoteService } from "../services/notes";
import type { UserService } from "../services/users";
import { errorResponse, position, syncFields } from "./workout";

// Clients' notes and pain flags on their workouts, and their coaches' replies (PRD §15). A client
// writes theirs offline, so they come through POST /sync.

/** A client's note or pain flag on their session or one of its exercises (PRD §15). */
export const WorkoutNoteSchema = z
  .object({
    ...syncFields,
    subject: z.enum(CLIENT_NOTE_SUBJECTS),
    /** The session. */
    subjectId: z.uuid(),
    /** The exercise's position in the day for `loggedExercise`; null for `session`. */
    subjectPosition: position.nullable(),
    /** The exercise's name, or the workout's title, as the client saw it. */
    subjectName: z.string().trim().max(120).nullable().default(null),
    /** A plain note or a pain flag. (`kind` names the record type in a sync batch.) */
    noteKind: z.enum(CLIENT_NOTE_KINDS),
    body: z.string().trim().min(1).max(NOTE_LIMITS.bodyMaxLength),
  })
  .openapi("WorkoutNote");

export const NoteReplySchema = z
  .object({
    id: z.uuid(),
    coachId: z.uuid(),
    coachName: z.string(),
    body: z.string(),
    createdAt: z.iso.datetime(),
  })
  .openapi("NoteReply");

const ReplyParamSchema = z.object({ clientId: z.uuid(), noteId: z.uuid() });

export const replyToNoteRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/notes/{noteId}/reply",
  tags: ["Workout"],
  summary: "Reply to a client's note or pain flag",
  description:
    "The client's active coach (PRD §15). One reply per coach: a new one replaces the last. " +
    "Replying to a pain flag acknowledges it.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ReplyParamSchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z
            .object({ body: z.string().trim().min(1).max(NOTE_LIMITS.bodyMaxLength) })
            .strict(),
        },
      },
    },
  },
  responses: {
    200: {
      description: "The reply",
      content: {
        "application/json": {
          schema: z.object({
            reply: NoteReplySchema,
            acknowledgedAt: z.iso.datetime().nullable(),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    404: errorResponse("No such note for this client"),
    422: errorResponse("The request is not valid"),
  },
});

export const removeReplyRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/notes/{noteId}/reply",
  tags: ["Workout"],
  summary: "Take back your reply to a client's note",
  description: "Opens a pain flag again when it was this reply that acknowledged it (PRD §15).",
  security: [{ bearerAuth: [] }],
  request: { params: ReplyParamSchema },
  responses: {
    200: {
      description: "Removed, or already gone",
      content: {
        "application/json": {
          schema: z.object({
            /** When the note is a pain flag that is still acknowledged. */
            acknowledgedAt: z.iso.datetime().nullable(),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    422: errorResponse("The request is not valid"),
  },
});

/** How long a reply waits on the client's Today. */
export const UNSEEN_REPLY_DAYS = 14;

export const listUnseenRepliesRoute = createRoute({
  method: "get",
  path: "/me/replies",
  tags: ["Workout"],
  summary: "Your coaches' replies you haven't put away yet, newest first",
  description: "Only the caller's own, from the last 14 days (PRD §15).",
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "The replies",
      content: {
        "application/json": {
          schema: z.object({
            replies: z.array(
              NoteReplySchema.extend({
                note: z.object({
                  kind: z.enum(CLIENT_NOTE_KINDS),
                  body: z.string(),
                  subjectName: z.string().nullable(),
                  wholeWorkout: z.boolean(),
                }),
                session: z.object({
                  id: z.uuid(),
                  localDate: z.iso.date(),
                  title: z.string().nullable(),
                }),
              }),
            ),
          }),
        },
      },
    },
    401: errorResponse("Not signed in"),
  },
});

export const markReplySeenRoute = createRoute({
  method: "post",
  path: "/me/replies/{replyId}/seen",
  tags: ["Workout"],
  summary: "Put a coach's reply away",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ replyId: z.uuid() }) },
  responses: {
    204: { description: "Put away" },
    401: errorResponse("Not signed in"),
    404: errorResponse("No such reply to one of your notes"),
    422: errorResponse("The request is not valid"),
  },
});

export const acknowledgePainFlagRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/notes/{noteId}/acknowledge",
  tags: ["Workout"],
  summary: "Acknowledge a client's pain flag, so it stops being highlighted",
  description:
    "The client's active coach, or the client in solo mode. Acknowledging again changes nothing.",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid(), noteId: z.uuid() }) },
  responses: {
    200: {
      description: "Acknowledged",
      content: {
        "application/json": { schema: z.object({ acknowledgedAt: z.iso.datetime() }) },
      },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    404: errorResponse("No such pain flag for this client"),
    422: errorResponse("The request is not valid"),
  },
});

export const PainFlagSchema = z
  .object({
    id: z.uuid(),
    body: z.string(),
    createdAt: z.iso.datetime(),
    /** True for a flag on the whole workout; false for one on an exercise. */
    wholeWorkout: z.boolean(),
    /** The exercise (or workout) it is about, as the client saw it; null if unknown. */
    subjectName: z.string().nullable(),
    /** The workout's local date and title. */
    localDate: z.iso.date(),
    sessionTitle: z.string().nullable(),
  })
  .openapi("PainFlag");

export const listPainFlagsRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/pain-flags",
  tags: ["Workout"],
  summary: "The client's pain flags not acknowledged yet, oldest first",
  description:
    "The client's active coach, or the client in solo mode. Includes flags from workouts still in progress or never finished, so none is missed (PRD §15).",
  security: [{ bearerAuth: [] }],
  request: { params: z.object({ clientId: z.uuid() }) },
  responses: {
    200: {
      description: "Open pain flags",
      content: { "application/json": { schema: z.object({ flags: z.array(PainFlagSchema) }) } },
    },
    401: errorResponse("Not signed in"),
    403: errorResponse("Not the client's active coach"),
    422: errorResponse("The request is not valid"),
  },
});

/** A reply as the API sends it. */
export const replyDto = (reply: NoteReply) => ({
  ...reply,
  createdAt: reply.createdAt.toISOString(),
});

/** Mounted by createApp, which signs the caller in first. */
export function noteRoutes(users: UserService, notes: NoteService, now: () => Date) {
  return createRouter()
    .openapi(listPainFlagsRoute, async (c) => {
      const { clientId } = c.req.valid("param");
      await requirePlanAuthority(users, c.get("user"), clientId);
      const flags = await notes.listOpenPainFlags(clientId);
      return c.json(
        { flags: flags.map((flag) => ({ ...flag, createdAt: flag.createdAt.toISOString() })) },
        200,
      );
    })
    .openapi(acknowledgePainFlagRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      // The coach, or a solo user looking after themselves (PRD §19).
      await requirePlanAuthority(users, c.get("user"), clientId);
      const acknowledgedAt = await notes.acknowledgePainFlag(clientId, noteId, now());
      if (!acknowledgedAt) return c.json(errorBody("not_found", "Pain flag not found."), 404);
      return c.json({ acknowledgedAt: acknowledgedAt.toISOString() }, 200);
    })
    .openapi(replyToNoteRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      const user = c.get("user");
      await requireActiveCoachOf(users, user, clientId);
      const { body } = c.req.valid("json");
      const saved = await notes.reply(user.id, clientId, noteId, body, now());
      if (!saved) return c.json(errorBody("not_found", "Note not found."), 404);
      return c.json(
        {
          reply: replyDto(saved.reply),
          acknowledgedAt: saved.acknowledgedAt?.toISOString() ?? null,
        },
        200,
      );
    })
    .openapi(removeReplyRoute, async (c) => {
      const { clientId, noteId } = c.req.valid("param");
      const user = c.get("user");
      await requireActiveCoachOf(users, user, clientId);
      const acknowledgedAt = await notes.removeReply(user.id, clientId, noteId);
      return c.json({ acknowledgedAt: acknowledgedAt?.toISOString() ?? null }, 200);
    })
    .openapi(listUnseenRepliesRoute, async (c) => {
      // Only the caller's own: no ids in the request (PRD §3.6).
      const since = new Date(now().getTime() - UNSEEN_REPLY_DAYS * 86_400_000);
      const replies = await notes.listUnseenReplies(c.get("user").id, since);
      return c.json(
        {
          replies: replies.map(({ note, session, ...reply }) => ({
            ...replyDto(reply),
            note,
            session,
          })),
        },
        200,
      );
    })
    .openapi(markReplySeenRoute, async (c) => {
      const { replyId } = c.req.valid("param");
      const seen = await notes.markReplySeen(c.get("user").id, replyId, now());
      if (!seen) return c.json(errorBody("not_found", "Reply not found."), 404);
      return c.body(null, 204);
    });
}
