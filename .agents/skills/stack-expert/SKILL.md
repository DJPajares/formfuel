---
name: stack-expert
description: Use when writing or reviewing code that uses FormFuel's stack (Next.js, React, Tailwind, shadcn/ui, Hono, Zod, Prisma, Supabase, Serwist, Dexie, next-intl, Turborepo, Vercel). Holds version-specific rules and common mistakes for this repo.
---

# FormFuel tech stack

Stack decision: `docs/decisions/0001-stack.md`. Environment: `docs/environment.md`. Versions are
whatever `package.json` and `pnpm-lock.yaml` pin. Check the installed major before you trust any
rule below. When a rule here and the current official docs disagree, the docs win: check them
(or Context7), then fix this file and add a Lessons line.

## Monorepo (pnpm + Turborepo)

- Add dependencies to the package that imports them (`pnpm --filter <pkg> add`), never to the root,
  except shared tooling. Internal packages use `workspace:*`.
- Packages ship TypeScript source (no build step). Their consumers list them in Next's
  `transpilePackages`.
- A new script that should run everywhere must also be a task in `turbo.json`, with correct
  `dependsOn` and `outputs`. Otherwise caching hides stale results.
- Postinstall scripts are opt-in through `allowBuilds` in `pnpm-workspace.yaml`. Allow only what
  the build actually needs.
- Code in `packages/shared` stays pure and framework-free: no React, Hono, Prisma or `process.env`.
- TypeScript 7 (`typescript@^7`) in every package that type-checks, as in the owner's other
  projects. Lint is oxlint (root `.oxlintrc.json`, `oxlint --deny-warnings .` per package), not
  ESLint: typescript-eslint has no TypeScript 7 support until 7.1 ships a compiler API. Disable a
  rule inline only with a reason (`// oxlint-disable-next-line <rule> -- <why>`). Linting isn't
  type-aware, so rules such as `no-floating-promises` don't run: await or `void` promises yourself.

## Next.js (App Router, v16)

- No `src` folder: `app/`, `components/`, `lib/`, `i18n/` and `messages/` sit at the `apps/web`
  root, `@/*` maps to that root, and `proxy.ts` goes there too.
- Request APIs are async: `await params`, `await searchParams`, `await cookies()`, `await headers()`.
- Request interception lives in `proxy.ts` (Next 16 renamed it from `middleware.ts`). Keep it
  light: refresh the session, redirect, and nothing else. Authorization still happens in the API.
- `cacheComponents` is on. Dynamic data must sit inside `<Suspense>` or be marked `"use cache"`
  with a `cacheLife`/`cacheTag`. Never cache per-user data under a shared key.
- Server Components by default. Add `"use client"` only at the leaf that needs state, effects or
  browser APIs. Never import server-only modules (env secrets, Prisma) into client code.
- Only `NEXT_PUBLIC_*` variables reach the browser, and they are inlined at build time.
- Server Actions are public POST endpoints. FormFuel writes product data through `apps/api`, so the
  web app doesn't use Server Actions for product data.
- Use `next/link` for navigation, `next/image` for exercise images (with width, height or `fill`
  plus `sizes`) and `next/font` for the typeface.

## React 19

- Effects aren't for derived state. Compute it during render or with `useMemo`.
- Lists need stable keys from data ids, never array indexes for reorderable lists (plan builder).
- Live-mode timers read a stored end timestamp. See `offline-sync`.

## Tailwind CSS 4 and shadcn/ui

- Theme tokens live in CSS (`@theme` in `globals.css`). There's no `tailwind.config.js`. Use token
  utilities that exist in `globals.css` (`bg-card`, `text-muted-foreground`; brand tokens such as
  `surface` only once #10 adds them to `@theme`, since Tailwind silently drops unknown utilities), never raw hex colors or arbitrary colors.
- Mobile-first: base classes are the phone layout; `md:` is tablet and `lg:` is desktop
  (`docs/brand/README.md`). Use `@container` for components that sit in panes.
- Add components with `pnpm dlx shadcn@latest add <name>` (in `apps/web`), then theme them. Don't
  hand-roll a control that shadcn/ui provides. This project's shadcn style uses Base UI primitives.
- Keep focus rings visible, and keep `motion-safe:`/`motion-reduce:` on any CSS animation.
- Motion library: `motion` (`motion/react-m` inside `<MotionProvider>` using `LazyMotion` with
  `domAnimation` and `strict`, plus `<MotionConfig reducedMotion="user">`). Always use
  `import * as m from "motion/react-m"` (never full `motion` from `motion/react`) to keep the PWA
  bundle small, and guard any `repeat: Infinity` ambient animations with `useReducedMotion() === false`.

## Hono API (`apps/api`)

- Routes are defined with `createRoute` from `@hono/zod-openapi` and registered with
  `app.openapi(...)`. Import `z` from `@hono/zod-openapi` so `.openapi()` metadata works.
- Chain registrations (`app.openapi(a, h).openapi(b, h)`) or `app.route()` sub-apps, and export the
  resulting type. An unchained `app.get(...)` on its own line drops out of `AppType`, and the RPC
  client loses the route without a type error.
- Read input only through `c.req.valid("json" | "param" | "query")`. Validation failures go through
  the shared `defaultHook` (422 `validation_error`). Every response status a handler returns must
  be declared in the route's `responses`.
- Errors use `errorBody()` from `src/errors.ts`. Unknown errors become a 500 that logs `err.name`
  only. Never log request bodies, tokens or health-adjacent fields.
- `src/server.ts` must `export default` the app itself, so `notFound` and `onError` still apply.
  `pnpm build` bundles it with esbuild into `dist/server.mjs`, and `api/index.mjs` re-exports it
  as the Vercel Function (`vercel.json`: framework null, every path rewritten to `/api`). Don't
  switch back to Vercel's zero-config Hono build: it type-checks with its own setup and can't find
  the Node types under TypeScript 7.
- Signed-in routes sit behind `requireAuth` (`src/auth/middleware.ts`), which puts the caller in
  `c.get("user")`. `app.use("/me")` matches only that exact path, so each new route path needs
  its own `requireAuth`. Routes that touch a client's data call `requireSelf`, `requireActiveCoachOf` or
  `requireClientAccess` from `src/auth/access.ts`, with deny tests. An
  area that has moved (ADR 0005) keeps its queries and rules in `src/services/<area>.ts` and its
  handlers in `src/routes/<area>.ts`, mounted by `create-app.ts`; its tests call the app on a real
  database with `useTestApp()` from `src/test-database.ts`. The rest still goes through the `Store`
  interface (`src/store.ts`) and `memoryStore()`. Don't add methods to `Store`: move the area.
- The esbuild bundle is ESM with a `createRequire` banner, because `pg` (under Prisma's adapter)
  is CommonJS and calls `require("events")`. Without it the function crashes on first DB use.
  Vercel runs `pnpm build` in `apps/api` without Turborepo, so that script generates the Prisma
  client itself first.
- CORS allows only `WEB_ORIGIN`. Auth uses a `Bearer` token, not cookies, so no credentials mode.
- Each handler stays thin: authorize, validate, call a `packages/shared` rule or Prisma, shape
  the response.

## Zod 4

- Use top-level string formats (`z.email()`, `z.uuid()`, `z.iso.datetime()`), not the old
  `z.string().email()` chain.
- Customize messages with `{ error: ... }`. `message` is deprecated.
- Use `z.uuid()` for UUIDv7 ids (RFC 9562), not `z.guid()`.
- Share request and response schemas through `packages/shared` when the web app also validates
  them (offline queue).

## Prisma (`packages/db`)

- The API is moving from Prisma 7 to 8 one area at a time (ADR 0005). New and moved code uses 8:
  `getOrm()` from `@formfuel/db/orm`, helpers from `@formfuel/db/orm-client`. Prisma 8 is a different
  API, so read `node_modules/@prisma/orm-postgres/skills/prisma-8/` in `packages/db` first.
- Prisma 8 differences that bite: `undefined` in a filter throws; `where` on a to-one relation is
  `.some(...)`; list columns read as nullable (use `listOf`); `Decimal` is a `BigNumber`; `@db.Date` is
  an ISO string; a duplicate is SQL state 23505 (`isUniqueViolation`), not `P2002`.
- Never run one transaction across both clients. Move code that shares a transaction together.
- Until every area has moved, Prisma 7 owns the schema and migrations (`prisma7` CLI,
  `prisma7.config.ts`). After a schema change run `pnpm --filter @formfuel/db generate`.
- Prisma 7 reads CLI connection settings from `prisma7.config.ts`
  (`datasource.url` = `DIRECT_URL` for migrations) and connects at runtime through a driver adapter
  (`@prisma/adapter-pg`) with the pooled `DATABASE_URL`. Prisma 6 and earlier use
  `url`/`directUrl` in `schema.prisma`.
- Supabase transaction pooler (port 6543): add `pgbouncer=true` on Prisma 6 and 7. Migrations
  always go through the direct URL (port 5432).
- One `PrismaClient` per process (a module-level singleton). On serverless, keep the pool small.
- Never edit an applied migration. Add a new one with `prisma7 migrate dev --name <name>`, and
  review the generated SQL for destructive steps before you commit it.
- Every model and enum has `@@schema("formfuel")`; never use `public` (the Supabase project is shared).
- Partial unique indexes use the `partialIndexes` preview: `@@unique([col], where: raw("..."), map: "...")`.
- Every migration that creates a table also runs `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` with no
  policies (PRD §3.6). Check with `select tablename from pg_tables where schemaname = 'formfuel' and not rowsecurity`.
- The generated client lives in `packages/db/src/generated` (git-ignored); `build` and `typecheck` regenerate it.
- Each multi-row write that must be all-or-nothing goes in `$transaction`. Idempotent sync writes
  use `upsert` keyed by the client UUIDv7.
- Select only the fields the response needs. Watch for N+1 queries in loops. Use `include` or a
  single `findMany` with `in`.
- Store loads as decimal kilograms. Store timestamps as UTC `DateTime`.

## Supabase

- The web app uses Supabase only for auth (`@supabase/ssr`: `lib/supabase/{client,server,proxy}.ts`
  and the root `proxy.ts` that refreshes the session). Product data goes through the API, which
  `lib/api.ts` calls with the session's access token.
- Sign-in uses PKCE: magic links and Google return a `code` to `/auth/callback`. Never change the
  project's Site URL or email templates: the project is shared. Add redirect URLs only.
- Inside `onAuthStateChange`, defer Supabase calls with `setTimeout`, or they can deadlock.
- The API verifies `Authorization: Bearer <access token>` against the project JWKS
  (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`, cached), checking `issuer` and
  `audience: "authenticated"`. On the web server, trust `getClaims()` (or `getUser()`), never the
  user object from `getSession()`.
- No service role key anywhere (`docs/environment.md`). RLS stays enabled with no policies on
  product tables.
- Storage: the `formfuel-exercise-videos` bucket is public-read (prefixed: the Supabase project is shared). Exercise images are drawn in code from muscles, not stored files.

## Serwist (PWA)

- Next 16 builds with Turbopack, so use `@serwist/turbopack`: the service worker is served from a
  route handler (`app/serwist/[path]/route.ts` via `createSerwistRoute`) and registered with
  `SerwistProvider`. Confirm against the Serwist docs before setting it up.
- The service worker is disabled in development. Test offline with a production build
  (`docs/development.md`).
- Precache the app shell and offline fallback. Never cache API writes or authenticated API
  responses under shared keys. With the webpack plugin (`@serwist/next`) instead, git-ignore the generated `public/sw*` files.

## Dexie (IndexedDB)

- Schema changes add a new `db.version(n + 1).stores(...)` with an `upgrade()` when data moves.
  Never change an existing version's schema.
- Index only queried fields. The primary key is the client UUIDv7.
- In React, read with `useLiveQuery`. Write locally first, then enqueue. See `offline-sync`.

## next-intl

- Every user-facing string comes from `messages/en.json`: `useTranslations` in client components,
  `getTranslations` in server components. Use ICU plurals for counts ("1 set" / "3 sets").
- Format numbers, dates and units with the next-intl formatters (`useFormatter`), never string
  concatenation. Weights use tabular numerals in the UI.
- The catalog is `apps/web/messages/en.json`; keys are typed (`i18n/global.d.ts`), so a wrong
  key fails typecheck. No locale in URLs: `apps/web/i18n/request.ts` picks the locale.
- Show loads, grams and kcal with `formatLoad`, `formatGrams` and `formatEnergy` from
  `@/lib/format`. Loads stay kilograms until that call.
- oxlint's `react/jsx-no-literals` rejects text in JSX children, bare or as a string
  expression (`{"..."}`). It doesn't check props, so
  `aria-label`, `placeholder` and `alt` text must come from the catalog by review.
- Rich-text tag functions (`t.rich`) live at module level, not inline, to satisfy
  `no-unstable-nested-components`.

## Vercel

- Two projects: `formfuel` (root `apps/web`) and `formfuel-api` (root `apps/api`), region
  `sin1`. A new env var needs adding to the app's `.env.example` (`apps/web`, `apps/api` or `packages/db`), `docs/environment.md`, and the Post-merge
  action of the PR.
- Functions are stateless and may cold-start. No in-memory state that must survive between requests.
- The web app finds the API through `relatedProjects` (`@vercel/related-projects` in
  `next.config.ts`), never a hard-coded preview URL. API CORS takes `WEB_ORIGIN` entries with one
  `*`; keep the pattern scoped to this team's `formfuel-*-djpajares-projects.vercel.app`.

## Testing

- Vitest for pure rules (`packages/shared`), API authorization and sync idempotency. Test Hono
  routes with `app.request()`, no server needed.
- No E2E tests unless asked.

## References

- Next.js: https://nextjs.org/docs
- Hono: https://hono.dev/docs · Zod OpenAPI: https://hono.dev/examples/zod-openapi
- Zod 4: https://zod.dev/v4
- Prisma: https://www.prisma.io/docs
- Supabase Auth JWTs: https://supabase.com/docs/guides/auth/jwts
- Serwist: https://serwist.pages.dev/docs
- Dexie: https://dexie.org/docs/
- next-intl: https://next-intl.dev/docs
- Tailwind CSS: https://tailwindcss.com/docs · shadcn/ui: https://ui.shadcn.com/docs

## Lessons

<!-- One line per mistake that happened on this project, with date and the PR or issue. -->

- 2026-11-29 (#31): a wrapper around the Hono app in `server.ts` dropped `notFound`; export the app itself.
- 2026-11-29 (#31): `src/app.ts` risked being picked as the Vercel entrypoint; it's now `create-app.ts`.
- 2026-11-29 (#31): pnpm refused esbuild's postinstall until it was added to `allowBuilds`.
- 2026-11-29 (#31): `cp .env.example .env` sets empty vars to `""`, so `??` defaults never apply; use `||`.
- 2026-11-29 (#31): copying an `HTTPException`'s `res` headers into `c.json` overwrote `content-type`.
- 2026-11-29 (#42): Serwist's `defaultCache` caches cross-origin GETs (the API) by URL; put a `NetworkOnly` cross-origin rule first.
- 2026-11-29 (#41): the TS 7 bump broke lint ("typescript-eslint does not support TS 7.0"); ESLint was replaced by oxlint.
- 2026-11-29 (#44): Vercel's zero-config Hono build failed with TS2688 (no 'node' types) on TS 7; the API now ships an esbuild bundle.
- 2026-11-29 (#44): `engines.node` `>=24` made Vercel use Node 26; pin `24.x`.
- 2026-11-29 (#44): the API esbuild bundle inlines all dependencies; when Prisma lands, mark `@prisma/client` external.
