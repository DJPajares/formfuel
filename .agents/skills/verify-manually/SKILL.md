---
name: verify-manually
description: Use after implementing a UI or behavior change, to verify it in the running app against the issue's Manual Test or acceptance criteria.
---

1. Start the dev servers (`pnpm dev`, see `docs/development.md`). Open the web app in the built-in
   browser or a browser MCP. If neither is available, give the user the steps and ask for the results.
2. Follow each Manual Test step. Also check empty, error and loading states, phone (390 px), tablet (768 px) and desktop (1440 px) widths in each role the screen serves,
   and keyboard access on coach screens.
3. For live workout or food logging changes, also test offline with a production build
   (`docs/development.md#testing-offline-behavior`): log while offline, reload, reconnect, confirm sync.
4. Report pass or fail per step with evidence (what you saw, plus a screenshot when useful). Fix the
   failures and re-run.
5. Use only seed or fixture accounts (`pnpm db:seed`). Never use the user's real credentials.
