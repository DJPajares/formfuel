import { createRoute, z } from "@hono/zod-openapi";

const PushDeviceSchema = z
  .object({
    token: z
      .string()
      .max(200)
      .regex(/^Expo(nent)?PushToken\[[\w:-]+\]$/),
  })
  .strict()
  .openapi("PushDevice");

const errorResponse = {
  description: "Not signed in, or the token is invalid or expired",
  content: {
    "application/json": {
      schema: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
    },
  },
};

const responses = {
  204: { description: "Done" },
  401: errorResponse,
  422: { ...errorResponse, description: "The request is not valid" },
};
// The token is an address anyone could send to, so it stays out of the URL, which gets logged.
const request = {
  body: { required: true, content: { "application/json": { schema: PushDeviceSchema } } },
};

export const savePushDeviceRoute = createRoute({
  method: "put",
  path: "/me/push-devices",
  tags: ["Account"],
  summary: "Send the caller's alerts to this phone",
  description:
    "New inbox activity is sent to it from now on. A phone gets one person's alerts: whoever " +
    "turned them on there last.",
  security: [{ bearerAuth: [] }],
  request,
  responses,
});

export const removePushDeviceRoute = createRoute({
  method: "post",
  path: "/me/push-devices/remove",
  tags: ["Account"],
  summary: "Stop sending the caller's alerts to this phone",
  security: [{ bearerAuth: [] }],
  request,
  responses,
});
