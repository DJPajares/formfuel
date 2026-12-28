import { COACH_PROFILE_LIMITS as L, COACHING_FORMATS } from "@formfuel/shared";
import { createRoute, z } from "@hono/zod-openapi";
import { errorBody } from "../errors";
import { createRouter } from "../router";
import type { ProfileService } from "../services/profiles";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

/**
 * One line of text: trimmed, no control or invisible format characters (except the zero-width
 * joiner that builds emoji such as 🏋️‍♀️), and blank saved as null so an empty part stays hidden.
 */
const ONE_LINE = /^(?:[^\p{Cc}\p{Cf}]|\u200D)*$/u;
const line = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(ONE_LINE)
    .transform((value) => value || null)
    .nullable();

/**
 * The bio keeps its line breaks (Windows ones made plain); a pasted tab becomes a space. Other
 * hidden characters fail.
 */
const paragraph = (max: number) =>
  z
    .string()
    .transform((value) => value.replaceAll("\r\n", "\n").replaceAll("\t", " ").trim())
    .pipe(
      z
        .string()
        .max(max)
        .regex(/^(?:[^\p{Cc}\p{Cf}]|\n|\u200D)*$/u),
    )
    .transform((value) => value || null)
    .nullable();

/** A coach's Profile, as the people they invite and their clients see it. */
export const CoachProfileSchema = z
  .object({
    headline: z.string().nullable(),
    bio: z.string().nullable(),
    location: z.string().nullable(),
    format: z.enum(COACHING_FORMATS).nullable(),
    specialties: z.array(z.string()),
    experienceYears: z.int().min(0).nullable(),
    checkIns: z.string().nullable(),
    languages: z.string().nullable(),
    certifications: z.string().nullable(),
    takingClients: z.boolean(),
  })
  .openapi("CoachProfile");

export const CoachProfileUpdateSchema = z
  .object({
    headline: line(L.headlineMax),
    bio: paragraph(L.bioMax),
    location: line(L.locationMax),
    format: z.enum(COACHING_FORMATS).nullable(),
    specialties: z
      .array(z.string().trim().min(1).max(L.specialtyMax).regex(ONE_LINE))
      .max(L.specialtiesMax)
      // The same specialty twice is kept once, first spelling wins.
      .transform((list) =>
        list.filter(
          (item, i) =>
            list.findIndex((other) => other.toLocaleLowerCase() === item.toLocaleLowerCase()) === i,
        ),
      ),
    experienceYears: z.int().min(0).max(L.experienceYearsMax).nullable(),
    checkIns: line(L.checkInsMax),
    languages: line(L.languagesMax),
    certifications: line(L.certificationsMax),
    takingClients: z.boolean(),
  })
  .strict()
  .openapi("CoachProfileUpdate");

const ProfileBody = {
  "application/json": { schema: z.object({ profile: CoachProfileSchema.nullable() }) },
};

export const getCoachProfileRoute = createRoute({
  method: "get",
  path: "/me/coach-profile",
  tags: ["Account"],
  summary: "The signed-in coach's own Profile",
  security: [{ bearerAuth: [] }],
  responses: {
    200: { description: "The Profile, or null before the first save", content: ProfileBody },
    401: error("Not signed in, or the token is invalid or expired"),
    403: error("The caller isn't a coach"),
  },
});

export const saveCoachProfileRoute = createRoute({
  method: "put",
  path: "/me/coach-profile",
  tags: ["Account"],
  summary: "Replace the signed-in coach's Profile",
  description: "Blank text fields are saved as null and stay hidden from clients.",
  security: [{ bearerAuth: [] }],
  request: {
    body: { required: true, content: { "application/json": { schema: CoachProfileUpdateSchema } } },
  },
  responses: {
    200: { description: "The saved Profile", content: ProfileBody },
    401: error("Not signed in, or the token is invalid or expired"),
    403: error("The caller isn't a coach"),
    422: error("The request is not valid"),
  },
});

/** Mounted by createApp, which signs the caller in first. */
export function coachProfileRoutes(profiles: ProfileService) {
  return createRouter()
    .openapi(getCoachProfileRoute, async (c) => {
      // Only the caller's own Profile: no ids in the request (PRD §3.6).
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a Profile."), 403);
      return c.json({ profile: await profiles.get(user.id) }, 200);
    })
    .openapi(saveCoachProfileRoute, async (c) => {
      const user = c.get("user");
      if (!user.isCoach) return c.json(errorBody("forbidden", "Only coaches have a Profile."), 403);
      const profile = await profiles.save(user.id, c.req.valid("json"));
      return c.json({ profile }, 200);
    });
}
