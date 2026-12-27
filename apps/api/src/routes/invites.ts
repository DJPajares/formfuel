import { createRoute, z } from "@hono/zod-openapi";
import { INVITE_TOKEN_PATTERN } from "@formfuel/shared";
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
