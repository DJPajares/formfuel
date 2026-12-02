import { createRoute, z } from "@hono/zod-openapi";
import {
  MAX_BLOCK_SESSIONS,
  MAX_BLOCK_WEEKS,
  MAX_WEEKLY_TARGET,
  MIN_WEEKLY_TARGET,
} from "@formfuel/shared";
import { ScheduleModeSchema } from "./assignments";
import { BlockSettingsSchema, IsoWeekdaySchema } from "./plans";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const error = (description: string) => ({
  description,
  content: { "application/json": { schema: ErrorSchema } },
});

const ClientIdParamSchema = z.object({ clientId: z.uuid() });
const BlockParamSchema = z.object({ clientId: z.uuid(), blockId: z.uuid() });

const WeeksSchema = z.int().min(1).max(MAX_BLOCK_WEEKS);
const SessionsSchema = z.int().min(1).max(MAX_BLOCK_SESSIONS);
const TrainingDaysSchema = z.int().min(MIN_WEEKLY_TARGET).max(MAX_WEEKLY_TARGET);

export const ProgramBlockSchema = BlockSettingsSchema.extend({
  id: z.uuid(),
  planId: z.uuid().openapi({ description: "The client's own copy of the plan." }),
  planTitle: z.string(),
  dayCount: z.int().min(0),
  scheduleMode: ScheduleModeSchema,
  status: z.enum(["ended", "current", "queued"]),
  /** Actual for ended and current blocks, planned for queued ones; null when unknown. */
  start: z.iso.date().nullable(),
  /** The last date; null while a block runs on with no length. */
  end: z.iso.date().nullable(),
  /** The dates come from a sessions length at the block's days per week. */
  estimated: z.boolean(),
  lengthWeeks: WeeksSchema.nullable(),
  lengthSessions: SessionsSchema.nullable(),
  weekdays: z.array(IsoWeekdaySchema),
  completedSessions: z.int().min(0),
}).openapi("ProgramBlock");

export const ProgramSchema = z
  .object({
    /** Days a week the client can train, for the fit check; null when not set. */
    trainingDaysPerWeek: TrainingDaysSchema.nullable(),
    blocks: z.array(ProgramBlockSchema),
  })
  .openapi("Program");

const LengthFields = {
  lengthWeeks: WeeksSchema.nullable(),
  lengthSessions: SessionsSchema.nullable(),
};
const oneLength = (value: { lengthWeeks: number | null; lengthSessions: number | null }) =>
  (value.lengthWeeks === null) !== (value.lengthSessions === null);

export const AddBlockSchema = z
  .object({
    planId: z.uuid(),
    start: z.enum(["after", "nextMonday"]).openapi({
      description:
        "After the last block, or from next Monday: the current block then ends this Sunday.",
    }),
    ...LengthFields,
    scheduleMode: ScheduleModeSchema,
    /** Calendar blocks: the weekdays quick fill uses when the block starts. */
    weekdays: z.array(IsoWeekdaySchema).max(7),
    /** The coach's today on their device. */
    localDate: z.iso.date(),
  })
  .strict()
  .refine(oneLength, { error: "Give the block a length in weeks or in sessions." })
  .openapi("AddBlock");

export const UpdateBlockSchema = z
  .object({
    ...LengthFields,
    /** The coach's today: a current calendar block's dates change from here on. */
    localDate: z.iso.date(),
  })
  .strict()
  .refine(oneLength, { error: "Give the block a length in weeks or in sessions." })
  .openapi("UpdateBlock");

export const TrainingDaysUpdateSchema = z
  .object({ trainingDaysPerWeek: TrainingDaysSchema.nullable() })
  .strict()
  .openapi("TrainingDaysUpdate");

export const getProgramRoute = createRoute({
  method: "get",
  path: "/clients/{clientId}/program",
  tags: ["Program"],
  summary: "The client's program: finished, current and queued blocks with their dates",
  description:
    "`date` is today on the caller's device. Reading the program first moves it on: a current " +
    "block that is over hands over to the next queued block (PRD §8.5).",
  security: [{ bearerAuth: [] }],
  request: { params: ClientIdParamSchema, query: z.object({ date: z.iso.date() }) },
  responses: {
    200: { description: "The program", content: { "application/json": { schema: ProgramSchema } } },
    401: error("Not signed in"),
    403: error("Not the client or their active coach"),
    422: error("The request is not valid"),
  },
});

export const addBlockRoute = createRoute({
  method: "post",
  path: "/clients/{clientId}/program/blocks",
  tags: ["Program"],
  summary: "Add a copy of one of the coach's plans to the client's program",
  description:
    "With no current block it starts today; otherwise it is queued (PRD §8.5). A block that " +
    "doesn't fit the client's training days is refused.",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: AddBlockSchema } } },
  },
  responses: {
    201: {
      description: "The new block",
      content: {
        "application/json": {
          schema: z.object({ blockId: z.uuid(), status: z.enum(["current", "queued"]) }),
        },
      },
    },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("The coach has no such plan"),
    409: error("The program changed at the same time, or too many blocks are queued"),
    422: error("The request is not valid, or the block doesn't fit the client's training days"),
  },
});

export const updateBlockRoute = createRoute({
  method: "patch",
  path: "/clients/{clientId}/program/blocks/{blockId}",
  tags: ["Program"],
  summary: "Change the length of the current or a queued block (for example, extend it)",
  security: [{ bearerAuth: [] }],
  request: {
    params: BlockParamSchema,
    body: { required: true, content: { "application/json": { schema: UpdateBlockSchema } } },
  },
  responses: {
    204: { description: "Changed" },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("No such current or queued block of this coach's"),
    422: error("The request is not valid, or the length would end the current block before today"),
  },
});

export const removeBlockRoute = createRoute({
  method: "delete",
  path: "/clients/{clientId}/program/blocks/{blockId}",
  tags: ["Program"],
  summary: "Remove a queued block",
  security: [{ bearerAuth: [] }],
  request: { params: BlockParamSchema },
  responses: {
    204: { description: "Removed" },
    401: error("Not signed in"),
    403: error("Not this coach's active client, and not yourself in solo mode"),
    404: error("No such queued block of this coach's"),
  },
});

export const setTrainingDaysRoute = createRoute({
  method: "put",
  path: "/clients/{clientId}/training-days",
  tags: ["Program"],
  summary: "Set how many days a week the client can train (the block fit check)",
  description: "The client's coach, or the client themselves (PRD §8.5).",
  security: [{ bearerAuth: [] }],
  request: {
    params: ClientIdParamSchema,
    body: { required: true, content: { "application/json": { schema: TrainingDaysUpdateSchema } } },
  },
  responses: {
    200: {
      description: "Saved",
      content: { "application/json": { schema: TrainingDaysUpdateSchema } },
    },
    401: error("Not signed in"),
    403: error("Not the client or their active coach"),
    422: error("The request is not valid"),
  },
});
