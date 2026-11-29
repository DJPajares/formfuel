import { describe, expect, it, vi } from "vitest";

describe("server entrypoint", () => {
  it("keeps the JSON error shape for unknown routes", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("WEB_ORIGIN", "http://localhost:3000");
    const { default: app } = await import("./server");
    const res = await app.request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found." } });
  });
});
