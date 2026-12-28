# 0005. Move to Prisma 8 and split the API into services

- Status: Accepted · Date: 2026-12-27 · Decider: DJPajares
- PRD: §3.2, §3.3 (backend and data)

## Context

Prisma 8 is a different ORM from Prisma 7: another query API, no `prisma generate` and no
`@prisma/client`. Every query has to be rewritten to use it. At the same time nearly all of the API's
data code sits in one file (`store.ts`, about 5,500 lines), most handlers in another
(`create-app.ts`), and tests run against a second, in-memory implementation of the store, so real
queries are mostly untested. Since every query is touched anyway, the owner chose to simplify the
backend as part of the upgrade.

## Decision

- Keep one API and one database. No separate services to deploy.
- Each area gets one service, `apps/api/src/services/<area>.ts`, that holds its queries and the rules
  around them. Its handlers live with its route definitions in `src/routes/<area>.ts`. Pure rules
  shared with the apps stay in `packages/shared`.
- Areas move one at a time, one PR each. Prisma 7 and 8 run side by side on the same database
  meanwhile. A transaction never spans both clients, so code that shares one moves together.
- A moved area is tested through the real app on a real Postgres. Its half of the `Store` interface and
  of the in-memory store is deleted in the same PR.
- Prisma 7 owns the schema and migrations until the last area has moved. Then `store.ts`, the
  in-memory store and the Prisma 7 client are removed. The Prisma 7 command line tool stays for the
  migrations while FormFuel shares its database with other apps (see Consequences).
- Order: gyms and exercise availability (done, the pilot), nutrition (done), exercises (done), coach
  profiles, inbox and invites (done), plans, the calendar and ending a relationship (done),
  workouts and progress (done), account deletion, access checks and the user's own record (done), and
  last the seed (done).

## Consequences

- Program blocks and rotation plans, which no screen used, were removed from the API first (approved
  2026-12-28), so they are not moved. Their database columns stay.
- No schema or behavior change while areas move, and each PR can be reverted on its own.
- The API runs on Prisma 8 alone since 2026-12-28, with one connection pool per instance and a server
  bundle of 3.5 MB instead of 8.8 MB. The seed uses it too. Only the migrations still use Prisma 7.
- Prisma 8 can't read a partial `@@unique`, so it gets a copy of the schema without the two of them
  (`packages/db/scripts/contract-schema.ts`). The database still enforces both.
- Prisma 8 migrations keep one record per database (the `app` row in `prisma.signatures`), whatever
  schema an app uses. In a trial with two apps on one database the second was refused, and forcing it
  locked out the first. `wProject` also holds other apps, so Prisma 8 doesn't run its migrations
  there. They can move once FormFuel has a database of its own.
- The API tests need a local Postgres (`pnpm db:up`), and CI runs one.
