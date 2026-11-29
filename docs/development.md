# Development

> Available now: `dev` (web on 3000, API on 4000), `lint`, `typecheck`, `test`, `build`, `format`,
> `format:check`. Still planned: the `db:*` scripts (#7).

## Database setup

1. Create or get access to the Supabase development project (see [environment.md](environment.md#supabase)).
2. Fill `DATABASE_URL`, `DIRECT_URL` and the Supabase variables in `.env`.
3. Apply migrations and generate the Prisma client:

   ```bash
   pnpm db:migrate
   ```

4. Seed the exercise library and demo data (a demo coach, a demo client and one plan):

   ```bash
   pnpm db:seed
   ```

Create a new migration after changing `packages/db/prisma/schema.prisma`:

```bash
pnpm --filter @formfuel/db exec prisma migrate dev --name <short_name>
```

Never edit a migration that has been applied anywhere; add a new one.

## Everyday commands

Run from the repository root. Turborepo runs each task in every package that defines it.

| Command                             | Purpose                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `pnpm dev`                          | Web app on port 3000 and API on port 4000, with hot reload                       |
| `pnpm lint`                         | ESLint in every package                                                          |
| `pnpm typecheck`                    | `tsc --noEmit` in every package                                                  |
| `pnpm test`                         | Vitest unit tests                                                                |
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

After the gates pass, the `Claude review` job runs the `review-pr` skill and approves or requests
changes as `github-actions[bot]`. Merging stays with the owner. It skips drafts, forks and
Dependabot PRs, and skips itself when neither the `CLAUDE_CODE_OAUTH_TOKEN` nor the `ANTHROPIC_API_KEY` secret is set.

## Testing offline behavior

1. Run `pnpm build` and start the web app in production mode (`pnpm --filter @formfuel/web start`):
   the service worker is disabled in development.
2. Open the app, sign in, and open Today once so the shell and plan are cached.
3. In the browser devtools, set the network to Offline (or use airplane mode on a phone).
4. Complete sets, then go back online and confirm the "Synced" indicator and the coach view.

To test on an iPhone, deploy a Vercel preview (each PR gets one) and add it to the home screen.

## Troubleshooting

| Symptom                                      | Fix                                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| `prisma migrate` hangs or fails on port 6543 | Migrations need `DIRECT_URL` (port 5432), not the pooled URL                  |
| API returns 401 locally                      | Check `SUPABASE_URL` matches the project the web app signs in to              |
| CORS error in the browser                    | Set `WEB_ORIGIN=http://localhost:3000` for the API                            |
| Stale UI after deploy                        | The service worker serves the old shell once; reload twice or clear site data |
| `.claude/skills` is a text file on Windows   | `git config core.symlinks true` (Developer Mode on), then re-checkout         |
