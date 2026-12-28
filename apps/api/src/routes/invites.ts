import { canInvite, INVITE_TOKEN_PATTERN, inviteExpiresAt, isInviteOpen } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { errorBody } from "../errors";
import { hashInviteToken, newInviteToken } from "../invite-token";
import { createRouter } from "../router";
import type { ProfileService } from "../services/profiles";
import type { RelationshipService } from "../services/relationships";
import { CoachProfileSchema } from "./coach-profile";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const unauthorized = error("Not signed in, or the token is invalid or expired");
const invalid = error("The request is not valid");

// The token (the invite's code) travels in the body, never the URL, so it stays out of request logs.
const TokenBody = z.object({ token: z.string().regex(INVITE_TOKEN_PATTERN) }).strict();

export const InviteCreateSchema = z
  .object({ clientName: z.string().trim().max(80).optional() })
  .strict()
  .openapi("InviteCreate");

export const CreatedInviteSchema = z
  .object({
    id: z.uuid(),
    token: z.string(),
    clientName: z.string().nullable(),
    expiresAt: z.iso.datetime(),
  })
  .openapi("CreatedInvite");

// No `clientName`: it's the coach's private label, and anyone holding the link can call this.
export const InvitePreviewSchema = z
  .object({
    coachName: z.string(),
    // What the coach wrote on their Profile, so the person can see who they'd train with.
    coachProfile: CoachProfileSchema.nullable(),
    expiresAt: z.iso.datetime(),
  })
  .openapi("InvitePreview");

export const createInviteRoute = createRoute({
  method: "post",
  path: "/invites",
  tags: ["Invites"],
  summary: "Create a single-use invite",
  description:
    "Coaches only. The token is the code a client can type, and what the invite link holds. " +
    "It is returned once and works for 14 days.",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: InviteCreateSchema } } },
  },
  responses: {
    201: {
      description: "The new invite",
      content: { "application/json": { schema: CreatedInviteSchema } },
    },
    401: unauthorized,
    403: error("The caller isn't a coach"),
    409: error("The coach has as many clients as their plan allows"),
    422: invalid,
  },
});

export const lookupInviteRoute = createRoute({
  method: "post",
  path: "/invites/lookup",
  tags: ["Invites"],
  summary: "Who sent an invite, before signing in",
  request: {
    body: { required: true, content: { "application/json": { schema: TokenBody } } },
  },
  responses: {
    200: {
      description: "The invite can be accepted",
      content: { "application/json": { schema: InvitePreviewSchema } },
    },
    404: error("The invite was used, expired or never existed"),
    422: invalid,
  },
});

export const acceptInviteRoute = createRoute({
  method: "post",
  path: "/invites/accept",
  tags: ["Invites"],
  summary: "Accept an invite from a coach",
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          // Train with the new coach from now (default), or keep the current plan for now.
          schema: TokenBody.extend({ trainNow: z.boolean().optional() }),
        },
      },
    },
  },
  responses: {
    200: {
      description: "The caller now has this coach",
      content: { "application/json": { schema: z.object({ coachName: z.string() }) } },
    },
    401: unauthorized,
    404: error("The invite was used, expired or never existed"),
    409: error("This coach already coaches the caller, or this is their own invite"),
    422: invalid,
  },
});

const inviteGone = errorBody(
  "invite_unavailable",
  "This invite has expired or was already used. Ask your coach for a new one.",
);

/** Mounted by createApp, which signs the caller in first, except to look an invite up. */
export function inviteRoutes(
  relationships: RelationshipService,
  profiles: ProfileService,
  now: () => Date,
) {
  const findOpenInvite = async (token: string) => {
    const invite = await relationships.findInvite(hashInviteToken(token));
    return invite && isInviteOpen(invite, now()) ? invite : null;
  };

  return createRouter()
    .openapi(createInviteRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches can invite."), 403);
      const { plan, clients } = await relationships.coachPlan(user.id);
      if (!canInvite(plan, clients)) {
        return c.json(
          errorBody("client_limit", "You have as many clients as your plan allows."),
          409,
        );
      }
      const token = newInviteToken();
      const invite = await relationships.createInvite({
        coachId: user.id,
        tokenHash: hashInviteToken(token),
        clientName: c.req.valid("json").clientName || null,
        expiresAt: inviteExpiresAt(now()),
      });
      return c.json({ ...invite, token, expiresAt: invite.expiresAt.toISOString() }, 201);
    })
    .openapi(lookupInviteRoute, async (c) => {
      const invite = await findOpenInvite(c.req.valid("json").token);
      if (!invite) return c.json(inviteGone, 404);
      return c.json(
        {
          coachName: invite.coachName,
          coachProfile: await profiles.get(invite.coachId),
          expiresAt: invite.expiresAt.toISOString(),
        },
        200,
      );
    })
    .openapi(acceptInviteRoute, async (c) => {
      const user = c.get("user");
      const { token, trainNow = true } = c.req.valid("json");
      const invite = await findOpenInvite(token);
      if (!invite) return c.json(inviteGone, 404);
      if (invite.coachId === user.id) {
        return c.json(errorBody("own_invite", "This is your own invite."), 409);
      }
      const result = await relationships.acceptInvite(invite.id, user.id, now(), trainNow);
      if (result === "unavailable") return c.json(inviteGone, 404);
      if (result === "alreadyCoached") {
        return c.json(errorBody("already_coached", "This coach already coaches you."), 409);
      }
      return c.json({ coachName: invite.coachName }, 200);
    });
}
