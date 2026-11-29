import { describe, expect, it } from "vitest";
import { isTimeZone } from "./time-zone";

describe("isTimeZone", () => {
  it.each([
    "Asia/Manila",
    "Asia/Singapore",
    "Asia/Ho_Chi_Minh",
    "Asia/Kolkata",
    "Europe/Kyiv",
    "UTC",
  ])("accepts %s", (tz) => expect(isTimeZone(tz)).toBe(true));

  it.each(["Mars/Olympus", "Etc/Unknown", "+05:30", "-08:00", "", "Asia/Manila; DROP"])(
    "rejects %s",
    (tz) => expect(isTimeZone(tz)).toBe(false),
  );
});
