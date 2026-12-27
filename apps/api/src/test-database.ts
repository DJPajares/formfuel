// Test helpers for areas that have moved to a service (ADR 0005): the real app on a real database.
import { createDb } from "@formfuel/db";
import { createOrm } from "@formfuel/db/orm";
import { uuidv7 } from "@formfuel/shared";
import { afterAll, beforeAll } from "vitest";
import { createApp } from "./create-app";
import { createServices } from "./services";
import { prismaStore } from "./store";
import { TEST_DATABASE_URL } from "./test-database-url";
import { testKeys } from "./test-support";

/**
 * The app on the test database, for one test file. Files run at the same time on the same database
 * and nothing is cleaned up, so each test makes its own people with `person()` and never counts
 * rows it didn't add.
 */
export function useTestApp() {
  const orm = createOrm(TEST_DATABASE_URL);
  const db = createDb(TEST_DATABASE_URL);
  let keys: Awaited<ReturnType<typeof testKeys>>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    keys = await testKeys();
    app = createApp({
      webOrigins: [],
      auth: { verifyToken: keys.verifyToken, store: prismaStore(() => db) },
      services: createServices(() => orm),
    });
  });
  afterAll(async () => {
    await Promise.all([orm.close(), db.$disconnect()]);
  });

  return {
    models: orm.orm.formfuel,
    /** A new user, and a function that calls the API as them. */
    async person() {
      const id = uuidv7();
      await orm.orm.formfuel.User.create({ id, displayName: "Test" });
      const token = await keys.sign(id);
      const call = (method: string, path: string, body?: unknown) =>
        app.request(path, {
          method,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      return { id, call };
    },
    /** Calls the API signed out. */
    signedOut: (method: string, path: string) => app.request(path, { method }),
  };
}
