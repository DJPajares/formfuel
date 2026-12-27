import { execFileSync } from "node:child_process";
import { TEST_DATABASE_URL } from "./test-database-url";

/** Creates the test database when it's missing and applies the migrations, once per test run. */
export default function setup() {
  const { hostname, pathname } = new URL(TEST_DATABASE_URL);
  // Tests write rows, so never against a hosted or development database.
  if (!["localhost", "127.0.0.1"].includes(hostname) || !pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must be a local database whose name ends in _test.");
  }
  try {
    execFileSync("pnpm", ["--filter", "@formfuel/db", "migrate:deploy"], {
      env: { ...process.env, DIRECT_URL: TEST_DATABASE_URL },
      stdio: "pipe",
      encoding: "utf8",
    });
  } catch (err) {
    const { stdout, stderr } = err as { stdout?: string; stderr?: string };
    throw new Error(
      `The API tests need Postgres. Start it with \`pnpm db:up\`.\n${stdout ?? ""}${stderr ?? ""}`,
      { cause: err },
    );
  }
}
