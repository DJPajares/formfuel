import { expect, it, vi } from "vitest";

vi.mock("./use-answer", () => ({}));
vi.mock("./supabase", () => ({}));
vi.mock("./api", () => ({}));
const { timeAgo } = await import("./inbox");

const now = Date.parse("2026-12-24T12:00:00Z");

it("words a time in the largest unit that fits", () => {
  expect(timeAgo("2026-12-24T11:59:30Z", now)).toEqual({ unit: "now", count: 0 });
  expect(timeAgo("2026-12-24T11:01:00Z", now)).toEqual({ unit: "minutes", count: 59 });
  expect(timeAgo("2026-12-23T13:00:00Z", now)).toEqual({ unit: "hours", count: 23 });
  expect(timeAgo("2026-12-22T11:00:00Z", now)).toEqual({ unit: "days", count: 2 });
  // A phone clock that runs behind.
  expect(timeAgo("2026-12-24T12:05:00Z", now).unit).toBe("now");
});
