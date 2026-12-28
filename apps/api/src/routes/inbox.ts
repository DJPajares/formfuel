import { createRoute, z } from "@hono/zod-openapi";
import { createRouter } from "../router";
import type { InboxService } from "../services/inbox";

/** How far back the inbox looks, and how many lines it shows. */
const INBOX_DAYS = 14;
const INBOX_LIMIT = 30;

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

/** Mounted by createApp, which signs the caller in first. */
export function inboxRoutes(inbox: InboxService, now: () => Date) {
  return createRouter()
    .openapi(getInboxRoute, async (c) => {
      // Only the caller's own inbox: no ids in the request (PRD §3.6).
      const user = c.get("user");
      const at = now();
      const since = new Date(at.getTime() - INBOX_DAYS * 24 * 60 * 60 * 1000);
      const [events, seenAt] = await Promise.all([
        inbox.list(user.id, since, INBOX_LIMIT),
        inbox.seenAt(user.id),
      ]);
      const items = events.map((event) => ({
        ...event,
        at: event.at.toISOString(),
        // `at` is when the server got it (a late offline sync is still new).
        unread: seenAt === null || event.at > seenAt,
      }));
      const unread = { coach: 0, client: 0 };
      for (const item of items) if (item.unread) unread[item.view] += 1;
      return c.json({ items, unread }, 200);
    })
    .openapi(markInboxSeenRoute, async (c) => {
      const upTo = new Date(c.req.valid("json").upTo);
      const at = now();
      await inbox.markSeen(c.get("user").id, upTo > at ? at : upTo);
      return c.body(null, 204);
    });
}
