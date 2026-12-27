import { createRoute, z } from "@hono/zod-openapi";

/** How far back the inbox looks, and how many lines it shows. */
export const INBOX_DAYS = 14;
export const INBOX_LIMIT = 30;

const InboxItemSchema = z
  .object({
    id: z.string(),
    kind: z.enum([
      "workoutFinished",
      "painFlag",
      "note",
      "inviteAccepted",
      "workoutsScheduled",
      "workoutMoved",
      "coachReplied",
    ]),
    view: z.enum(["coach", "client"]),
    at: z.iso.datetime(),
    // The client (coach view) or the coach (client view) the line is about.
    personId: z.uuid(),
    personName: z.string(),
    // The workout's day title, when there is one. Notes, pain flags and replies never carry their text.
    title: z.string().nullable(),
    count: z.int().min(1).nullable(),
    // The workout's new date, for workoutMoved.
    date: z.iso.date().nullable(),
    // The workout to open: for one that was finished, written on or replied to.
    sessionId: z.uuid().nullable(),
    unread: z.boolean(),
  })
  .openapi("InboxItem");

const InboxSchema = z
  .object({
    items: z.array(InboxItemSchema),
    unread: z.object({ coach: z.int().min(0), client: z.int().min(0) }),
  })
  .openapi("Inbox");

const errorResponse = {
  description: "Not signed in, or the token is invalid or expired",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

export const getInboxRoute = createRoute({
  method: "get",
  path: "/me/inbox",
  tags: ["Account"],
  summary: "The signed-in user's notifications from the last 14 days",
  description:
    "Coach lines come from the caller's active clients; client lines from the caller's active " +
    "coach. Lines after the last `POST /me/inbox/seen` are unread.",
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: "The inbox", content: { "application/json": { schema: InboxSchema } } },
    401: errorResponse,
  },
});

export const markInboxSeenRoute = createRoute({
  method: "post",
  path: "/me/inbox/seen",
  tags: ["Account"],
  summary: "Mark the inbox read up to the newest line the user saw",
  description:
    "`upTo` is the newest `at` shown, so anything that arrived after the inbox loaded stays new. " +
    "A time in the future counts as now.",
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: z.object({ upTo: z.iso.datetime() }).strict() } },
    },
  },
  responses: {
    204: { description: "Marked read" },
    401: errorResponse,
    422: { ...errorResponse, description: "The request is not valid" },
  },
});
