# Environment

## Environment files

Each app has its own `.env`, like each Vercel project has its own variables. Copy the
`.env.example` next to it and fill in the empty values.

| File                                | Read by                        | Vercel project | Committed |
| ----------------------------------- | ------------------------------ | -------------- | --------- |
| `apps/web/.env.example` → `.env`    | The web app (Next.js loads it) | `formfuel`     | Example   |
| `apps/api/.env.example` → `.env`    | The API in `pnpm dev`          | `formfuel-api` | Example   |
| `packages/db/.env.example` → `.env` | Prisma migrations and the seed | None           | Example   |
| `apps/mobile/.env.example` → `.env` | The native app                 | None           | Example   |
| Vercel project settings             | Preview and production deploys | Both           | No        |

The `.env.example` files hold every variable name, with local defaults where they're safe. The
`.env` files are git-ignored. A variable already set in your shell wins over a `.env` file.

Variables starting with `NEXT_PUBLIC_` are exposed to the browser. Never put a secret in one.
The same goes for `EXPO_PUBLIC_` and the native app: `EXPO_PUBLIC_SUPABASE_URL`,
`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_WEB_URL`. Installable builds take these from
`apps/mobile/eas.json`, not from `.env`. Updates to installed apps take the same values from
`.github/workflows/publish-update.yml`, which signs in to Expo with the GitHub Actions repository
secret `EXPO_TOKEN`: a personal access token from <https://expo.dev/settings/access-tokens>. It can
do anything in that Expo account, so keep it only there.

## Supabase

**What it's for:** Postgres (product data, via Prisma in the API), Auth (email and password with
emailed one-time codes, plus Google sign-in), Storage (exercise demo videos).

**Project:** the deployed app shares the existing Supabase project `wProject`
(`ap-southeast-1`, Singapore) with other apps for now. Production gets its own project, created
later by decision. Local development keeps product data in its own Docker Postgres (see
[Local database](#local-database)) and uses `wProject` only for sign-in. To stay separate inside
the shared project:

- All FormFuel tables, enums and Prisma's `_prisma_migrations` live in the Postgres schema
  `formfuel`. Nothing goes in `public`. Other apps have their own schemas; never touch them.
- `formfuel` is not in the API's exposed schemas, and `anon` and `authenticated` have no access to
  it. RLS is also on for every table, with no policies.
- Storage buckets are prefixed: `formfuel-exercise-videos`.
- Supabase Auth is project-wide, so a person who signs up in another app on this project has the
  same auth user. FormFuel only creates its `User` row on first FormFuel sign-in. Moving to a
  dedicated project later means users sign in again; product data moves with a schema dump.
- **Before production (open decision):** the API accepts any valid `wProject` token, so a person
  who signed up only for another app gets a FormFuel `User` row (with their Google name) the first
  time their token reaches the API, and FormFuel sign-ups are visible to other apps' admins.
  Production must use a dedicated project, or gate first-user creation (for example on a
  FormFuel-specific `app_metadata` claim). Record the choice in an ADR.

| Variable                                   | Where to find it                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | Dashboard: Project Settings > API > Project URL                                                              |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`     | Dashboard: Project Settings > API Keys > publishable (or legacy anon) key                                    |
| `DATABASE_URL`                             | Dashboard: Connect > ORMs > Prisma: the pooled connection string (port 6543, add `?pgbouncer=true`)          |
| `DIRECT_URL`                               | Same screen: the direct or session connection string (port 5432). `prisma7.config.ts` adds `schema=formfuel` |

**First-time setup**

1. Auth > Providers: enable **Email** (with **Confirm email** turned on, minimum password length
   set, and leaked-password protection enabled on Pro plans and above) and **Google** (needs a
   Google OAuth client; follow the Supabase guide linked from that screen). These settings are
   project-wide, so other apps on `wProject` see the same providers.
2. Auth > Email Templates: **Confirm signup** and **Reset password** must show `{{ .Token }}` so
   users receive the one-time code to type into FormFuel (Supabase's defaults send a link instead).
   Email templates are project-wide on `wProject`: confirm with other apps on `wProject` before
   changing them, or move FormFuel to its own Supabase project.
3. Auth > URL Configuration: **don't change the Site URL** (other apps use it). Only add these to
   the redirect allow list, since Google sign-in passes its own callback URL:
   - `http://localhost:3000/auth/callback`
   - `https://formfuel-*-djpajares-projects.vercel.app/auth/callback` (previews)
   - `https://formfuel.wndrhive.com/auth/callback` (production) and
     `https://formfuel-djpajares-projects.vercel.app/auth/callback` (production team URL)

   If FormFuel's callback isn't on the allow list, Supabase sends the user to the shared Site URL
   (another app) instead, so Google sign-in seems to do nothing.

4. Project Settings > JWT Keys: the current signing key must be asymmetric (ECC or RSA; the
   default for projects created since 2025). The API verifies tokens against the public JWKS and
   has no shared secret.
5. Storage: exercise images need no bucket, because the app draws each exercise's muscle map
   itself. Create a public bucket `formfuel-exercise-videos` for licensed demo clips. Upload each
   clip a seeded exercise names as its `animation` (for example `pull-up.mp4`, `dumbbell-fly.mp4` from the
   free [MoveKit sample](https://movekit.com/free-sample)) to its root, and limit its allowed MIME
   types to `video/mp4` and `video/webm`. Add no SELECT policy on `storage.objects` for it: a
   public bucket serves files by URL without one, and a policy would let anyone list the bucket.
   These clips are licensed: never commit them to this repository or publish a list of their URLs,
   and keep the original download and licence outside git.
6. Run `pnpm db:migrate` and `pnpm db:seed` (see [development.md](development.md#database-setup)).

The service role key is not needed: the API reaches Postgres through Prisma and verifies user
tokens with the project's public JWKS. Don't add it to any env file.

**Troubleshooting:** a free project pauses after a week of inactivity; restore it from the dashboard.

## Local database

`docker-compose.yml` runs Postgres 17 for local development (`pnpm db:up`), bound to
`127.0.0.1` only. The `.env.example` files already hold these values; see
[development.md](development.md#database-setup).

| Variable              | Local value                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | `postgresql://formfuel:formfuel_dev@localhost:54330/formfuel` (API and db)                          |
| `DIRECT_URL`          | Same as `DATABASE_URL` (db only)                                                                    |
| `SHADOW_DATABASE_URL` | `postgresql://formfuel:formfuel_dev@localhost:54330/formfuel_shadow` (db only)                      |
| `POSTGRES_PORT`       | Optional, set in your shell for `pnpm db:up`: host port, default `54330` (change the URLs to match) |

`SHADOW_DATABASE_URL` is only for `prisma7 migrate dev`, which wipes it. Never point it at a shared
database, and never set it in Vercel.

## Vercel

**What it's for:** hosting `apps/web` (project `formfuel`) and `apps/api` (project
`formfuel-api`), with a preview deploy per pull request. Function region: `sin1` (Singapore).

| Project        | Root directory | Variables to set                                                   |
| -------------- | -------------- | ------------------------------------------------------------------ |
| `formfuel`     | `apps/web`     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| `formfuel-api` | `apps/api`     | `SUPABASE_URL`, `DATABASE_URL`, `WEB_ORIGIN`                       |

Set them in each project's Settings > Environment Variables, per environment (Preview, Production).
Hobby plan is for non-commercial use only; move to Pro before FormFuel charges coaches.

**How it's set up** (team `djpajares-projects`, both projects linked to `DJPajares/formfuel`):

- Every push to a PR branch deploys both projects. The PR shows both preview URLs. "Skip
  unaffected projects" is off on both, and neither has an Ignored Build Step: each web preview points
  at the API preview of the same branch, which must exist.
- `apps/web/vercel.json` lists `formfuel-api` under `relatedProjects`. At build time, `next.config.ts`
  sets `NEXT_PUBLIC_API_URL` to the API deployment of the same branch (production on `main`).
  Production also sets `NEXT_PUBLIC_API_URL=https://api.formfuel.wndrhive.com`, used only as the
  fallback when no related deployment is found.
- `WEB_ORIGIN` on `formfuel-api`: Production `https://formfuel.wndrhive.com,https://formfuel-djpajares-projects.vercel.app,https://formfuel-git-main-djpajares-projects.vercel.app`
  (the production domains and the `main` branch alias), Preview
  `https://formfuel-*-djpajares-projects.vercel.app`. The `*` matches one URL label, so any
  preview of this team's `formfuel*` projects can call the API preview (that includes the API's own
  previews, which is harmless). It could also match a project named
  `formfuel-<x>-djpajares-projects` in another account; that's acceptable because auth is a
  Bearer token (no cookies), and the wildcard is only on Preview.
- Production domains: web `formfuel.wndrhive.com` (plus the team URL
  `formfuel-djpajares-projects.vercel.app`), API `api.formfuel.wndrhive.com`. `formfuel.vercel.app`
  belongs to another Vercel account, so never add it to an allow list.
- `NEXT_PUBLIC_*` values are inlined at build time, so redeploy `formfuel` after changing one.
- Vercel login (Deployment Protection) is off on both projects, so phones and the web app reach
  previews without signing in. Turn it back on before previews hold real user data.
- `ENABLE_EXPERIMENTAL_COREPACK=1` on both, so Vercel installs with the repo's pinned pnpm.
  Node 24.x, region `sin1` (also in each `vercel.json`).
- `NEXT_PUBLIC_ENABLE_SPIKE=1` on `formfuel` Preview only, for the PWA spike (#6).

## App and deployment values

| Variable                   | Local value                        | Preview / Production                                                                      |
| -------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`      | `http://localhost:4000`            | Derived from the related `formfuel-api` deployment; production fallback set (see above)   |
| `WEB_ORIGIN`               | `http://localhost:3000`            | The web app's URLs (see Vercel above); one `*` allowed per entry (comma-separate several) |
| `NEXT_PUBLIC_ENABLE_SPIKE` | Empty (dev serves `/spike` anyway) | `1` only on a preview built for the PWA spike (#6, ADR 0002); empty in production         |
