import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// An update with other values would point installed apps at the wrong servers.
it("publishes updates with the same environment as the trial build", () => {
  const { env } = (
    JSON.parse(read("eas.json")) as { build: { trial: { env: Record<string, string> } } }
  ).build.trial;
  const published = Object.fromEntries(
    [
      ...read("../../.github/workflows/publish-update.yml").matchAll(
        /^ +(EXPO_PUBLIC_\w+): (.+)$/gm,
      ),
    ].map(([, name, value]) => [name, value]),
  );
  expect(published).toEqual(env);
});
