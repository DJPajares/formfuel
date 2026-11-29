---
name: review-change
description: Use before opening a PR on any non-trivial change. A read-only review of the diff against the issue and AGENTS.md, covering scope, acceptance criteria, correctness, security and cost fan-out.
---

Review the current diff (`git diff main...HEAD`) against the issue and AGENTS.md. Report findings
ranked by severity, each with file:line and a concrete failure scenario:

- Scope: anything outside the issue's Scope, or any future feature (PRD §17) that slipped in.
- Acceptance: each criterion met, not met, or untestable.
- Correctness: edge cases, error handling, data integrity, race conditions, offline replays.
- Security: API authorization on every route touching client data, injection, secrets, PII or
  health-adjacent data in logs or URLs.
- Cost: new paid provider calls, and loops or fan-out around them.
- Stack: rules and anti-patterns from `stack-expert` for the libraries the diff touches.
- Domain: rules from `fitness-coaching-expert` and the PRD §5 invariants the change touches.
  Leave deep UX and privacy review to `ux-review` and `privacy-review`.
- Rules: hard-coded user-facing text, accessibility, design-system misuse, business rules outside
  `packages/shared`, missing tests for business rules.
  Don't edit files. If nothing is wrong, say so in one line.
