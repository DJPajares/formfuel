// A throwaway Postgres from npm (no install needed on the runner), filled with made-up data.
import { readFileSync } from "node:fs";
import EmbeddedPostgres from "embedded-postgres";
const pg = new EmbeddedPostgres({ databaseDir: "/tmp/ffdb", user: "ff", password: "ff", port: 5432, persistent: false });
await pg.initialise();
await pg.start();
await pg.createDatabase("ffe2e");
const client = pg.getPgClient("ffe2e");
await client.connect();
await client.query(readFileSync(new URL("./dump.sql", import.meta.url), "utf8"));
await client.end();
console.log("database ready");
setInterval(() => {}, 1e6);
