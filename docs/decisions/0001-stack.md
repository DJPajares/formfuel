# 0001. Stack: Next.js PWA + Hono API in a pnpm/Turborepo monorepo, on Supabase and Vercel

- Status: Accepted · Date: 2026-11-29 · Decider: DJPajares

## Context

FormFuel needs a mobile-first client experience that works offline in gyms, a desktop coach
workspace, and a shared data model with business rules (rotation, PRs, volume, estimated duration)
used both online and offline. The builder is solo, prefers TypeScript, Next.js, pnpm, Prisma,
Supabase and Vercel, and asked for a monorepo with a separate API. First users are in Singapore
and the Philippines. A native app may follow if the PWA can't meet in-gym needs on iPhone.

## Decision

| Layer         | Choice                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Web           | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui; PWA via Serwist; offline store and write queue via Dexie (IndexedDB) |
| API           | Hono (TypeScript) in `apps/api`, Zod validation, OpenAPI generated from route schemas, typed client for the web app                    |
| Shared        | `packages/shared` for Zod schemas and pure business rules; `packages/db` for Prisma; `packages/config` for tooling config              |
| Data and auth | Supabase Postgres (via Prisma, API only), Supabase Auth (JWT verified in the API via JWKS), Supabase Storage                           |
| i18n          | next-intl                                                                                                                              |
| Repo          | pnpm workspaces + Turborepo                                                                                                            |
| Quality       | Prettier, oxlint, `tsc --noEmit` (TypeScript 7), Vitest, Husky + lint-staged, GitHub Actions                                           |
| Hosting       | Vercel (web and API as two projects, region `sin1`), Supabase (`ap-southeast-1`)                                                       |
| Tracker       | GitHub Issues + GitHub Projects                                                                                                        |

**Why Hono for the API:** it is a first-class backend on Vercel Functions with small bundles and fast
cold starts; its typed RPC client shares route types with the web app without code generation; and
`@hono/zod-openapi` produces an OpenAPI document that a future native client can consume. It also
runs on other runtimes (Node servers, Cloudflare, Supabase Edge Functions) if hosting changes.

## Alternatives considered

- **Fastify:** mature, fast, great plugin ecosystem; better suited to a long-running server than to
  serverless functions, and needs codegen or a shared schema layer for typed clients.
- **NestJS:** heavy structure and decorators for a solo builder and a small API surface.
- **Next.js route handlers only (no separate API):** simplest, but the user asked for a separate API,
  and a separate API keeps a future native app on the same backend.
- **tRPC:** excellent typing, but no plain REST/OpenAPI contract for a future native client.
- **Supabase direct from the client with RLS policies:** fewer moving parts, but business rules and
  authorization would spread across SQL policies and the client; offline sync is easier to reason
  about behind one API.

## Consequences

- Easy: shared types and rules across web and API; preview deploys per PR; one language everywhere.
- Harder: two deploy targets; Prisma on serverless needs the Supabase pooler (`DATABASE_URL` on 6543)
  and a direct URL for migrations; CORS between web and API origins.
- Revisit if: the iPhone PWA spike fails (add an Expo app in `apps/mobile` against the same API);
  API cold starts hurt live-mode sync (move the API to a long-running host such as Fly or Railway);
  Vercel cost grows with commercial use.

## Amendments

- 2026-11-29 (#43): ESLint was replaced by oxlint so the repo can use TypeScript 7, which
  typescript-eslint doesn't support yet (PRD §22).
