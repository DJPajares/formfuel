import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(`../node_modules/${path}`, import.meta.url), "utf8");

// The web app may move ahead. A mismatch here still builds, so only a phone would show what breaks.
it("uses the React version that React Native was built with", () => {
  const renderer = read("react-native/Libraries/Renderer/implementations/ReactFabric-prod.js");
  const { version } = JSON.parse(read("react/package.json")) as { version: string };
  expect(renderer.match(/reconcilerVersion: "([^"]+)"/)?.[1]).toBe(version);
});
