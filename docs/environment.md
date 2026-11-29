# Environment

## Environment files

| File                    | Holds                                            | Committed        |
| ----------------------- | ------------------------------------------------ | ---------------- |
| `.env.example`          | Every variable name, with comments, no values    | Yes              |
| `.env`                  | Your local values, read by all apps and packages | No (git-ignored) |
| Vercel project settings | Values for preview and production deploys        | Not in Git       |

Variables starting with `NEXT_PUBLIC_` are exposed to the browser. Never put a secret in one.

## Supabase

**What it's for:** Postgres (product data, via Prisma in the API), Auth (magic link and Google sign-in),
Storage (exercise images).

**Project:** development project `formfuel-dev` in `ap-southeast-1` (Singapore). Production is a
separate project, created later by decision.

| Variable                                   | Where to find it                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` | Dashboard: Project Settings > API > Project URL                                                     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`     | Dashboard: Project Settings > API Keys > publishable (or legacy anon) key                           |
| `DATABASE_URL`                             | Dashboard: Connect > ORMs > Prisma: the pooled connection string (port 6543, add `?pgbouncer=true`) |
| `DIRECT_URL`                               | Same screen: the direct or session connection string (port 5432)                                    |

**First-time setup**

1. Auth > Providers: enable Email (magic link) and Google (needs a Google OAuth client; follow the
   Supabase guide linked from that screen).
2. Auth > URL Configuration: set the Site URL to `http://localhost:3000` for development and add
   Vercel preview and production URLs to the redirect allow list.
3. Storage: create a public bucket `exercise-images` (read-only to the public; uploads only through the API or seed).
4. Run `pnpm db:migrate` and `pnpm db:seed` (see [development.md](development.md#database-setup)).

The service role key is not needed: the API reaches Postgres through Prisma and verifies user
tokens with the project's public JWKS. Don't add it to any env file.

**Troubleshooting:** a free project pauses after a week of inactivity; restore it from the dashboard.

## Vercel

**What it's for:** hosting `apps/web` (project `formfuel-web`) and `apps/api` (project
`formfuel-api`), with a preview deploy per pull request. Function region: `sin1` (Singapore).

| Project        | Root directory | Variables to set                                                                          |
| -------------- | -------------- | ----------------------------------------------------------------------------------------- |
| `formfuel-web` | `apps/web`     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_API_URL` |
| `formfuel-api` | `apps/api`     | `SUPABASE_URL`, `DATABASE_URL`, `WEB_ORIGIN`                                              |

Set them in each project's Settings > Environment Variables, per environment (Preview, Production).
Hobby plan is for non-commercial use only; move to Pro before FormFuel charges coaches.

## App and deployment values

| Variable              | Local value             | Preview / Production                                       |
| --------------------- | ----------------------- | ---------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | The `formfuel-api` deployment URL                          |
| `WEB_ORIGIN`          | `http://localhost:3000` | The `formfuel-web` deployment URL (comma-separate several) |

## GitHub

| Setting                                                             | Where                                                    | Used by                 |
| ------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------- |
| `CLAUDE_CODE_OAUTH_TOKEN` secret (preferred) or `ANTHROPIC_API_KEY` | Repo Settings > Secrets and variables > Actions          | `Claude review` CI job  |
| "Allow GitHub Actions to create and approve pull requests"          | Repo Settings > Actions > General > Workflow permissions | `Claude review` approve |

The [Claude GitHub App](https://github.com/apps/claude) must be installed on the repository. Get the OAuth
token by running `claude setup-token` on your computer; reviews then count against your Claude
subscription's usage limits. With an API key instead, each run is billed per token, so set a spend
limit in the Anthropic Console.
