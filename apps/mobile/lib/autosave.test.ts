import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Autosave, type SaveResult } from "./autosave";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setUp(results: (SaveResult | Error)[] = []) {
  const sent: string[] = [];
  const saver = new Autosave<string>("a", async (value) => {
    sent.push(value);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const result = results.shift() ?? "saved";
    if (result instanceof Error) throw result;
    return result;
  });
  return { saver, sent };
}

describe("Autosave", () => {
  it("saves once after a few quick changes", async () => {
    const { saver, sent } = setUp();
    saver.change((value) => `${value}b`);
    saver.change((value) => `${value}c`);
    expect(saver.read()).toEqual({ value: "abc", state: "saving" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual(["abc"]);
    expect(saver.read().state).toBe("saved");
  });

  it("sends a change made during a save after it, never at the same time", async () => {
    const { saver, sent } = setUp();
    saver.change(() => "b");
    const saved = saver.flush();
    saver.change(() => "c");
    expect(sent).toEqual(["b"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await saved).toBe(true);
    expect(sent).toEqual(["b", "c"]);
  });

  it("keeps a change that failed, and saves it when asked again", async () => {
    const { saver, sent } = setUp([new Error("offline")]);
    saver.change(() => "b");
    const first = saver.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await first).toBe(false);
    expect(saver.read()).toEqual({ value: "b", state: "failed" });
    const second = saver.flush();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await second).toBe(true);
    expect(sent).toEqual(["b", "b"]);
  });

  it("stops when it can't be changed anymore", async () => {
    const { saver, sent } = setUp(["closed"]);
    saver.change(() => "b");
    const saved = saver.flush();
    saver.change(() => "c");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await saved).toBe(true);
    expect(sent).toEqual(["b"]);
  });
});
