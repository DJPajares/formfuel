# AGENTS.md

## Project

FormFuel: a coach and client workout and nutrition app. Coaches build and assign plans; clients
follow them mid-set with one-tap, offline-proof logging and track calories and macros.

> **Plans your clients can follow mid-set. Adherence you can trust.**

The approved product requirements live in `PRD.md`. GitHub Issues (on the FormFuel GitHub Project
board) is the source of truth for issue-backed implementation. Shipped behavior and task status do
not silently amend the product contract.

## Project IDs

- Repository: `DJPajares/formfuel` (default branch `main`)
- Tracker: GitHub Issues in this repository, on the GitHub Project `FormFuel` (owner `DJPajares`).
  Every issue belongs to this repository and the project board. Never file one elsewhere.
- Milestones: `1 Foundation`, `2 Core training loop`, `3 Nutrition`, `4 Should-haves`
- Deploy: Vercel team `djpajares-projects`, projects `formfuel` (web) and `formfuel-api` (Git-linked; only `main` deploys, preview deployments are off for now)
- Data: Supabase project `wProject` (`ap-southeast-1`), shared with other apps for development; FormFuel uses only the `formfuel` schema

## Working Rules

- Follow accepted product decisions. Don't reopen scope unless a task requires it.
- Every web screen works on phone, tablet and desktop for both coaches and clients (PRD §4.3).
- Keep UX simple, contextual and progressively disclosed. In live workout mode, every action is one
  tap and reachable with one thumb.
- Prefer the smallest implementation that satisfies the task and its acceptance criteria.
- Don't introduce future features (PRD §17) unless the current task explicitly includes them.
- Preserve future extensibility without building unused parallel systems.
- Don't hard-code user-facing text. Use next-intl message catalogs.
- Follow the design system (`docs/brand/README.md`) and shadcn/ui primitives over raw controls.
  Keep native semantics: actions are buttons, navigation is links, form controls stay native.
- Respect reduced-motion preferences and accessibility requirements (PRD §4.5).
- When unsure about a library API (Next.js, Hono, Prisma, Supabase, Serwist, Dexie, next-intl),
  verify it against current official docs (or a docs connector such as Context7) before using it.
- Use current stable dependency versions where practical.
- Use pnpm. Run tasks through Turborepo from the root (`pnpm lint`, `pnpm test`, ...), or filter a
  package with `pnpm --filter <name> <script>`.
- Product data is read and written only through `apps/api`. The web app never queries Postgres or
  Supabase REST for product data directly; it uses Supabase only for auth.
- Business rules (weekly progress, estimated duration, PRs, volume, day type) live in `packages/shared` as
  pure functions with unit tests. Don't duplicate them in `apps/web` or `apps/api`.
- Prisma migrations live in `packages/db`. Never edit an applied migration; add a new one.

## Tech Direction

- Frontend: Next.js (App Router), React, TypeScript, Tailwind CSS, installable PWA (Serwist + Dexie)
- UI foundation: shadcn/ui, dark theme first
- Native app (approved, being built): Expo in `apps/mobile`, for coaches and clients, on the same
  API (ADR 0004)
- Backend: Hono API in `apps/api`, Zod validation, OpenAPI docs, typed client for the web app
- Data/Auth/Storage: Supabase Postgres (via Prisma), Supabase Auth, Supabase Storage
- i18n: next-intl, English at launch
- Repo tooling: pnpm workspaces + Turborepo, Prettier, oxlint, Vitest, Husky + lint-staged
- Hosting: Vercel (web and API, region `sin1`), Supabase (`ap-southeast-1`)

Architecture changes need an ADR in `docs/decisions/` and the user's approval.

## Architecture Principles

- FormFuel owns its users, plans, logs and relationships. Providers (Supabase Auth, video hosts)
  supply identity or media; they don't own product data.
- Don't copy mutable provider data into permanent storage unless the PRD says so.
- Paid provider calls cost money per call. Before adding one, check what fans out around it.
- Editing or deleting a plan never changes logged history (PRD §5).
- Warm-up sets never count toward PRs or volume (PRD §11).
- Loads are stored in kilograms; convert only for display.
- Every offline-capable write uses a client-generated UUIDv7 and an idempotent upsert, so replaying
  a sync never duplicates data (PRD §20.1).
- A coach accesses only their active clients' data; a client accesses only their own (PRD §3.6).
  Every API route that reads or writes client data has an authorization test.
- Readiness, soreness and pain data never appear in URLs, logs or analytics payloads (PRD §20.3).

## Expertise

Load the matching expertise skill before building or reviewing work in its area. An issue's
**Expertise** field lists tags from this table.

| Tag       | Area                            | Skill                     | Expert review    | Load when                                                              |
| --------- | ------------------------------- | ------------------------- | ---------------- | ---------------------------------------------------------------------- |
| `domain`  | Strength coaching and nutrition | `fitness-coaching-expert` | —                | Any product behavior or data-model work                                |
| `ux`      | Mobile in-gym and coach UX      | `ux-mobile-gym`           | `ux-review`      | New or changed screens and flows                                       |
| `offline` | Offline-first PWA and sync      | `offline-sync`            | —                | Service worker, IndexedDB, sync, anything in live mode or food logging |
| `privacy` | Data privacy and access control | `data-privacy`            | `privacy-review` | Auth, API authorization, personal or health-adjacent data, logging     |
| `stack`   | The tech stack and its versions | `stack-expert`            | —                | Any code change (always, no tag needed)                                |

When a mistake in an area repeats, add one line to that skill's Lessons section.

## Issue-Tracker Workflow

GitHub Issues is the implementation source of truth for tracker-backed tasks.

Implement chat-originated requests directly. Don't create an issue unless the user explicitly
asks for one, whatever the task's size or risk. Requests that come from the tracker, or that
reference an existing issue, use that existing issue.

For each tracker-backed task:

1. Read the issue and its comments (`gh issue view <n> --comments`). Create it first only if the
   user explicitly asked for a new issue.
2. Check the issue's `Blocked by` relationships. If any blocker is open, stop and report.
3. Set the issue's Status to `In Progress` on the Project board.
4. Read only the relevant PRD sections and code, and load the skills named in the issue's
   Expertise field.
5. Confirm you aren't on `main` and that the branch has no merged or closed PR (see GitHub Rules).
   Create a branch named `<type>/<issue-number>-<short-slug>` (for example `feat/12-plan-builder`).
6. Implement only the task scope.
7. Run focused validation: lint, typecheck and tests for the touched packages, then build.
8. Self-review. Run the `review-change` skill for non-trivial changes (as a subagent where your
   tool has one), plus the expert review for each Expertise area that has one. Fix what they find.
9. Verify the Manual Test with the `verify-manually` skill when the issue has one.
10. Commit and push after re-running the branch checks.
11. Open a PR whose description contains `Fixes #<issue-number>`.
12. Confirm the PR shows in the issue's Development section. Run one review with the `review-pr`
    skill that finds every bug and needed fix, then apply all the fixes in one push, with CI green
    and every PR comment fixed or answered. Don't loop the reviewer.
    The owner only has to approve and merge.
13. Set the issue's Status to `In Review`.
14. Find the next unblocked task and set its Status to `Todo`.
15. Stop for human review.

For chat-originated tasks with no issue, skip every tracker step, including suggesting or
advancing a next issue. Still check the branch, implement only the requested scope, validate,
self-review, open a PR for code changes, and run one `review-pr` review on it, fixing everything
it finds in one push.

## Task Structure

Each executable issue contains:

- **Description:** a short, plain explanation of the change and why.
- **Scope:** the exact boundaries. **Out of scope:** tempting adjacent work that is excluded.
- **Suggested Model & Reasoning:** resolved when the task is created from the models currently
  available on each platform. Never hard-code model names in this file. Prefer the smallest capable
  model; use stronger reasoning for architecture, hard debugging, security-sensitive or complex
  multi-file work, or ambiguous requirements. Give one suggestion per tool ("Claude Code: … ·
  Antigravity: …"). If you can't verify a tool's model list, give a capability tier
  ("small/fast", "standard", "most capable, high reasoning"). Never guess a model name.
- **Expertise:** the tags from "Expertise" above (for example `domain, ux, offline`).
- **Acceptance Criteria:** a checklist of clear, independently verifiable items.
- **Dependencies:** real GitHub issue relationships (`Blocked by`), not prose.
- **PRD references:** the section numbers.
- **Manual Test:** numbered steps, only when a user can meaningfully verify the change.
- **Agent notes** (in a collapsed `<details>` block at the end): file hints, plan, risks.

## GitHub Rules

- Never commit or push to `main`. Check the branch before the first edit, and again right before
  every commit and every push. Merging a PR returns the working tree to `main` between turns, so
  a branch that was right earlier isn't evidence it still is.
- Never commit or push to a branch whose PR is merged or closed. Before every commit and push, run
  `gh pr list --head <branch> --state all --json number,state`. If any PR from the branch is `MERGED`
  or `CLOSED`, the branch is finished: pull `main`, cut a new branch, and open a new PR.
- Open a PR for every task that changes code. Include a short summary and simple steps to see the change.
- `main` is protected by a ruleset: PRs only, the `Quality gates` check required, no force-push or
  deletion. The owner's review and merge is the human gate. Never auto-merge.
- Close an issue (Status `Done`) only through its merged PR, unless the issue is non-code work.
- Link issues with `Fixes #<issue-number>` in the PR body.
- Use Conventional Commit style for commit subjects (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).

## Completion Response

Keep completion responses short.

Whenever merging needs a manual follow-up from the user (running a migration, adding an
environment variable or secret, triggering a workflow, changing a dashboard setting), list it
clearly under a **Post-merge action** heading.

For chat-originated tasks, summarize the changes and validation briefly, with the PR link if
there is one. Don't propose follow-up issues unless the user asks.

For tracker-backed tasks, use:

### Current

- PR: `<link>`
- Issue: `<link>`

### Next

- Issue: `<next unblocked task link>`
- Model: `<recommended model + reasoning level/platform>`
- Reason: `<one short sentence>`

## Context Efficiency

- Read only the relevant PRD sections.
- Don't repeatedly scan the whole repository.
- Run focused tests (`pnpm --filter <package> test`) before broad suites.
- Don't duplicate documentation, and keep this file short.
- Don't copy issue content into the PRD, or PRD content into issues beyond section references.

## Testing

- Check screens and behavior by hand in the built-in browser or a browser MCP, at phone (390 px),
  tablet (768 px) and desktop (1440 px) widths for each role the screen serves, and offline mode for live workout and food logging.
- Add unit tests only for important logic: business rules in `packages/shared`, API authorization,
  sync idempotency, data integrity. Don't add them for incidental code.
- Don't add E2E tests unless explicitly requested.
- Always run, for each task: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`
  (or the filtered equivalents for the touched packages).

## Human Control

The user is the final decision-maker for product decision gates, architecture changes, scope
changes, PR approval, merging, and release or deployment approval.
