import { expect, it, vi } from "vitest";
import { isGoogleReturn } from "./google";
import { tokenFromLink } from "./invite";

vi.mock("./supabase", () => ({}));
vi.mock("./api", () => ({}));
vi.mock("expo-web-browser", () => ({}));

const TOKEN = "Ab3_-".repeat(8) + "xyz";

it("finds the token in a pasted invite link", () => {
  expect(tokenFromLink(`https://example.com/invite#${TOKEN}`)).toBe(TOKEN);
  expect(tokenFromLink(`Join me: https://example.com/invite#${TOKEN}\nSee you!`)).toBe(TOKEN);
  expect(tokenFromLink(` ${TOKEN} `)).toBe(TOKEN);
});

it("refuses a link that is cut off or too long", () => {
  expect(tokenFromLink(`https://example.com/invite#${TOKEN.slice(1)}`)).toBeNull();
  expect(tokenFromLink(`https://example.com/invite#${TOKEN}x`)).toBeNull();
  expect(tokenFromLink("https://example.com/invite")).toBeNull();
  expect(tokenFromLink("")).toBeNull();
});

it("tells the end of a Google sign-in from the app's own links", () => {
  expect(isGoogleReturn("formfuel://google-auth?code=1")).toBe(true);
  expect(isGoogleReturn("/google-auth?code=1")).toBe(true);
  expect(isGoogleReturn("formfuel://plan")).toBe(false);
  expect(isGoogleReturn("/")).toBe(false);
});
