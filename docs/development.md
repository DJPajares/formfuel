# Development

> Available now: `dev` (web on 3000, API on 4000), `lint`, `typecheck`, `test`, `build`, `format`,
> `format:check`, `db:up`, `db:down`, `db:migrate`, `db:seed`.

## Database setup

Local development uses its own PostgreSQL 17 in Docker, so local work never touches the shared
Supabase `wProject` database. Sign-in still uses hosted Supabase Auth; only product data is local.

1. Copy each app's `.env.example` to `.env` (see [environment.md](environment.md#environment-files)):
   `apps/web`, `apps/api` and `packages/db`. The database URLs already point at the local container
   (port `54330`, so it can run next to other projects' databases). Fill in the Supabase values in
   `apps/web/.env` and `apps/api/.env` (see [environment.md](environment.md#supabase)).
2. Start Postgres (needs Docker Desktop or another Docker engine):

   ```bash
   pnpm db:up
   ```

3. Apply migrations and generate the Prisma client:

   ```bash
   pnpm db:migrate
   ```

4. Seed the exercise library. Add `SEED_DEMO=1` for a demo coach, a demo client and a 4-day
   plan assigned to that client. Both are safe to run again: rows have fixed ids and are updated
   in place.

   ```bash
   pnpm db:seed
   SEED_DEMO=1 pnpm db:seed
   ```

   Keep `SEED_DEMO` off on the shared `wProject` database. The demo users have no sign-in of their
   own, so they're only useful with a local database.

5. Stop Postgres with `pnpm db:down`. Data stays in the Compose volume (`formfuel-local_formfuel-postgres-data`). To start
   over, run `docker compose down -v` (this deletes all local data).

Your first sign-in on the local app creates your FormFuel account in the local database, separate
from your account on the deployed app.

**Migrating the hosted database:** to apply migrations to `wProject`, run `pnpm db:migrate` with
that project's `DIRECT_URL` (Supabase > Connect, session or direct string, port 5432) set in your
shell, which wins over `packages/db/.env`:

```bash
DIRECT_URL="postgresql://..." pnpm db:migrate
```

Do this after merging any PR that adds a migration, or before it when the PR says so. Deploys don't run
migrations.

Exercise images are muscle maps drawn in the browser from each exercise's muscles
(`packages/shared/src/muscle-map.ts`). There are no image files to generate or upload.

Create a new migration after changing `packages/db/prisma/schema.prisma`:

```bash
pnpm --filter @formfuel/db exec prisma7 migrate dev --name <short_name>
pnpm --filter @formfuel/db generate
```

The API and the seed use Prisma 8. Prisma 7 (`prisma7`) is kept only to write and apply migrations
([ADR 0005](decisions/0005-prisma-8-and-services.md)). `generate` updates the Prisma 8 client.

Never edit a migration that has been applied anywhere; add a new one.

## Everyday commands

Run from the repository root. Turborepo runs each task in every package that defines it.

| Command                             | Purpose                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm dev`                          | Web app on port 3000 and API on port 4000, with hot reload                       |
| `pnpm lint`                         | oxlint in every package (config in `.oxlintrc.json`)                             |
| `pnpm typecheck`                    | `tsc --noEmit` in every package                                                  |
| `pnpm test`                         | Vitest. The API tests need the local Postgres (`pnpm db:up`)                     |
| `pnpm build`                        | Production builds of web and API                                                 |
| `pnpm format` / `pnpm format:check` | Prettier write / check                                                           |
| `pnpm db:migrate`                   | Apply Prisma migrations (development) and generate the client                    |
| `pnpm db:seed`                      | Seed exercises and demo data                                                     |
| `pnpm --filter <package> <script>`  | Run one script in one package, for example `pnpm --filter @formfuel/shared test` |

## Running checks before a PR

```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

CI runs the same steps on every pull request (`.github/workflows/quality.yml`); the `Quality gates`
check is required to merge. A pre-commit hook (Husky + lint-staged) formats and lints staged files.

The API tests create and migrate their own database, `formfuel_test`, on the local Postgres. Set
`TEST_DATABASE_URL` to use another local one; its name must end in `_test`.

## Testing offline behavior

1. Run `pnpm build` and start the web app in production mode (`pnpm --filter @formfuel/web start`):
   the service worker is disabled in development.
2. Open the app, sign in, and open Today once so the shell and plan are cached.
3. In the browser devtools, set the network to Offline (or use airplane mode on a phone).
4. Complete sets, then go back online and confirm the "Synced" indicator and the coach view.

To test on an iPhone, deploy a Vercel preview (each PR gets one) and add it to the home screen.

## Troubleshooting

| Symptom                                       | Fix                                                                           |
| --------------------------------------------- | ----------------------------------------------------------------------------- |
| `prisma7 migrate` hangs or fails on port 6543 | Migrations need `DIRECT_URL` (port 5432), not the pooled URL                  |
| API returns 401 locally                       | Check `SUPABASE_URL` matches the project the web app signs in to              |
| CORS error in the browser                     | Set `WEB_ORIGIN=http://localhost:3000` for the API                            |
| Stale UI after deploy                         | The service worker serves the old shell once; reload twice or clear site data |
| `.claude/skills` is a text file on Windows    | `git config core.symlinks true` (Developer Mode on), then re-checkout         |

## Make someone a coach, or change their plan

Everyone signs up as a client on `free`. Plans can't be bought yet (PRD §14.3), so make someone a coach
by hand in the Supabase SQL editor (or `psql` locally, by user id), after they have signed in once. The
coach plans are `pro` and `plus`; the app shows it on the next load.

```sql
update formfuel."User"
set "isCoach" = true, "coachPlan" = 'pro'
where id = (select id from auth.users where email = 'coach@example.com');
```

To move a coach back to Free, set only `"coachPlan" = 'free'`: they keep the coach view and their clients,
and can't invite anyone new.
