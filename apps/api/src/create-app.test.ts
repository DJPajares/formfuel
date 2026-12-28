import { describe, expect, it, vi } from "vitest";
import { HTTPException } from "hono/http-exception";
import { createApp, originMatcher, parseOrigins } from "./create-app";
import { noServices } from "./test-support";

const WEB = "http://localhost:3000";

function makeApp() {
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  return createApp({
    services: noServices,
    webOrigins: [WEB],
    verifyToken: () => Promise.reject(new Error("unused")),
  });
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

describe("GET /openapi.json", () => {
  it("renders the OpenAPI document with distinct client summary schemas", async () => {
    const res = await makeApp().request("/openapi.json");
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { components?: { schemas?: Record<string, unknown> } };
    expect(doc.components?.schemas?.ClientSummary).toBeDefined();
    expect(doc.components?.schemas?.NutritionClientSummary).toBeDefined();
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

  it("logs the code of a database error without leaking its message or details", async () => {
    const app = makeApp();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    app.get("/db-boom", () => {
      throw Object.assign(
        new Error('duplicate key value violates unique constraint for "secret@example.com"'),
        { name: "SqlQueryError", sqlState: "23505", detail: "Key (email)=(secret@example.com)" },
      );
    });
    const res = await app.request("/db-boom");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "internal_error", message: "Something went wrong." },
    });
    const logged = errorSpy.mock.calls.at(-1)?.[0] as string;
    const parsed = JSON.parse(logged) as Record<string, unknown>;
    expect(parsed.error).toBe("SqlQueryError");
    expect(parsed.code).toBe("23505");
    expect(logged).not.toContain("secret@example.com");
    expect(logged).not.toContain("duplicate key");
  });

  it("logs why the database can't be reached, without its address", async () => {
    const app = makeApp();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    app.get("/db-down", () => {
      const cause = Object.assign(new Error("connect ECONNREFUSED 10.0.0.1:6543"), {
        code: "ECONNREFUSED",
      });
      throw new Error("Could not connect to 10.0.0.1", { cause });
    });
    expect((await app.request("/db-down")).status).toBe(500);
    const logged = errorSpy.mock.calls.at(-1)?.[0] as string;
    expect(JSON.parse(logged)).toMatchObject({ code: "ECONNREFUSED" });
    expect(logged).not.toContain("10.0.0.1");
  });

  it("keeps an HTTPException's headers but returns JSON", async () => {
    const app = makeApp();
    app.get("/locked", () => {
      const res = new Response("Unauthorized", {
        status: 401,
        headers: { "WWW-Authenticate": "Bearer" },
      });
      throw new HTTPException(401, { message: "Sign in first.", res });
    });
    const res = await app.request("/locked");
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe("Bearer");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({
      error: { code: "unauthorized", message: "Sign in first." },
    });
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

describe("originMatcher", () => {
  it("rejects an entry with more than one *", () => {
    expect(() => originMatcher(["https://a*b*c.test"])).toThrow("more than one");
  });

  const match = originMatcher([
    "https://formfuel-web.vercel.app",
    "https://formfuel-*-djpajares-projects.vercel.app",
  ]);

  it("allows exact origins and preview URLs that fit the pattern", () => {
    expect(match("https://formfuel-web.vercel.app")).toBe("https://formfuel-web.vercel.app");
    const preview = "https://formfuel-git-feat-12-plan-djpajares-projects.vercel.app";
    expect(match(preview)).toBe(preview);
  });

  it("rejects origins the pattern doesn't cover", () => {
    expect(match("https://formfuel-x-djpajares-projects.vercel.app.evil.example")).toBeNull();
    expect(match("https://evil.example/formfuel-x-djpajares-projects.vercel.app")).toBeNull();
    expect(match("https://formfuel-a.b-djpajares-projects.vercel.app")).toBeNull();
    expect(match("http://formfuel-x-djpajares-projects.vercel.app")).toBeNull();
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
