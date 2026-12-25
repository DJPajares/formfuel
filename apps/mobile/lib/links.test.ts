import { expect, it, vi } from "vitest";
import { isGoogleReturn } from "./google";

vi.mock("./supabase", () => ({}));
vi.mock("expo-web-browser", () => ({}));

it("tells the end of a Google sign-in from the app's own links", () => {
  expect(isGoogleReturn("formfuel://google-auth?code=1")).toBe(true);
  expect(isGoogleReturn("/google-auth?code=1")).toBe(true);
  expect(isGoogleReturn("formfuel://plan")).toBe(false);
  expect(isGoogleReturn("/")).toBe(false);
});
