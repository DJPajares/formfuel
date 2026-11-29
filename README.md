# FormFuel

**Plans your clients can follow mid-set. Adherence you can trust.**

FormFuel is a workout and nutrition app for independent fitness coaches and their clients. Coaches
build and assign structured plans on any device; clients follow them on their phone in the gym with
one-tap, offline-proof logging, and track calories and macros without a food-database slog.

## What you can do

- **Build plans:** sets, rep ranges, rest, supersets, set types and form cues, saved as templates.
- **See the day at a glance:** title, focus, target muscles and estimated duration before you start.
- **Train without signal:** pre-filled weights, one-tap sets, auto rest timer, swaps, PR summary.
- **Check form fast:** clean exercise images by default, video only when you ask for it.
- **Stay flexible:** rotation scheduling, so a missed day never breaks the week.
- **Log food fast:** quick-add, favorite meals and copy yesterday, with training and rest-day targets.

FormFuel is in active development. [PRD.md](PRD.md) defines the approved product;
[GitHub Issues](https://github.com/DJPajares/formfuel/issues) and the FormFuel GitHub Project track
implementation.

## Get started

> The monorepo and web app are in place. The API (#4) and database (#7) arrive with their
> Foundation issues; until then `pnpm dev` starts only the web app, and the database steps don't apply yet.

You need **Node.js 24 LTS**, **pnpm** (version pinned in `package.json` via `packageManager`;
enable it with `corepack enable`), and a **Supabase** project (see the environment guide).

1. Install dependencies and copy the environment template:

   ```bash
   pnpm install --frozen-lockfile
   cp .env.example .env
   ```

2. Fill in `.env` following the [environment guide](docs/environment.md). Keep credentials out of Git.
3. Prepare the database: see [Database setup](docs/development.md#database-setup).
4. Start the web app and the API:

   ```bash
   pnpm dev
   ```

Open [localhost:3000](http://localhost:3000) for the web app; the API runs on
[localhost:4000](http://localhost:4000) with OpenAPI docs at `/docs`. See the
[development guide](docs/development.md) for checks, seed data and troubleshooting.

## Stack and layout

| Area                       | Location            | Main technologies                                                              |
| -------------------------- | ------------------- | ------------------------------------------------------------------------------ |
| Web app (client and coach) | `apps/web`          | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Serwist, Dexie, next-intl |
| API                        | `apps/api`          | Hono, Zod, OpenAPI                                                             |
| Database                   | `packages/db`       | Prisma, Supabase Postgres                                                      |
| Shared rules and schemas   | `packages/shared`   | TypeScript, Zod, Vitest                                                        |
| Shared config              | `packages/config`   | TypeScript, ESLint, Prettier                                                   |
| Hosting                    | Vercel and Supabase | Singapore region                                                               |

## Working with AI coding agents

Rules for every agent live in [AGENTS.md](AGENTS.md), and skills live in [.agents/skills/](.agents/skills/).

| Tool        | How it picks up the project                                                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | `CLAUDE.md` imports `AGENTS.md`; skills through the `.claude/skills` symlink; subagents in `.claude/agents/`; permissions in `.claude/settings.json` |
| Antigravity | Reads `AGENTS.md` and `.agents/skills/` natively; custom agents in `.agents/agents/`                                                                 |

Start any task with "start the next task" or an issue number, for example "start #3".

On Windows, enable symlinks in Git (`git config core.symlinks true`, with Developer Mode on), or
`.claude/skills` checks out as a plain text file.

## Documentation

| Read about                          | Guide                                                       |
| ----------------------------------- | ----------------------------------------------------------- |
| Product requirements                | [PRD](PRD.md)                                               |
| AI agent rules and skills           | [AGENTS.md](AGENTS.md) · [.agents/skills/](.agents/skills/) |
| Local development and checks        | [Development](docs/development.md)                          |
| Environment variables and providers | [Environment](docs/environment.md)                          |
| Architecture decisions              | [Decisions](docs/decisions/)                                |
| Design system                       | [Brand](docs/brand/README.md)                               |
