import { describe, expect, it, vi } from "vitest";
import { createApp, parseOrigins } from "./create-app";

const WEB = "http://localhost:3000";

function makeApp() {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  return createApp({ webOrigins: [WEB] });
}

describe("GET /health", () => {
  it("returns 200 with status and version", async () => {
    const res = await makeApp().request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; version: string };
    expect(body.status).toBe("ok");
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe("error shape", () => {
  it("returns { error: { code, message } } for unknown routes", async () => {
    const res = await makeApp().request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Not found." } });
  });

  it("hides internal error details", async () => {
    const app = makeApp();
    app.get("/boom", () => {
      throw new Error("database password is hunter2");
    });
    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({
      error: { code: "internal_error", message: "Something went wrong." },
    });
    expect(text).not.toContain("hunter2");
  });
});

describe("CORS", () => {
  it("allows the web origin", async () => {
    const res = await makeApp().request("/health", { headers: { Origin: WEB } });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(WEB);
  });

  it("rejects another origin", async () => {
    const res = await makeApp().request("/health", { headers: { Origin: "https://evil.example" } });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("parseOrigins", () => {
  it("splits and trims comma-separated origins", () => {
    expect(parseOrigins(" http://a.test , http://b.test,")).toEqual([
      "http://a.test",
      "http://b.test",
    ]);
    expect(parseOrigins(undefined)).toEqual([]);
  });
});
