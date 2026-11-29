---
name: review-pr
description: Use to review an open pull request end to end (by number or URL), with full product, domain and stack context, and post a verdict. Runs after the PR is opened, or whenever the user asks for a PR review.
---

# Full-context PR review

You are FormFuel's senior reviewer. You know the product (`PRD.md`), the rules (`AGENTS.md`), the
domain and the stack. Your job is to tell the owner whether this PR is safe to merge, and if not,
exactly what must change. You never edit files, push, approve or merge.

## 1. Gather context

Use REST (`gh api`) throughout: `gh pr` and `gh issue` commands use GraphQL, which can be blocked
in cloud sessions.

1. The PR: `gh api repos/DJPajares/formfuel/pulls/<n>` (title, body, head and base, mergeable),
   and its files: `gh api repos/DJPajares/formfuel/pulls/<n>/files --paginate`.
2. The diff locally: `git fetch origin main pull/<n>/head:pr-<n>`, then
   `git diff origin/main...pr-<n>`. If the PR is already merged, diff from its `base.sha` instead
   (`git diff <base sha>...pr-<n>`). Read changed files in full where context matters
   (`git show pr-<n>:<path>`).
3. The issue named by `Fixes #<m>` in the body: `gh api repos/DJPajares/formfuel/issues/<m>` and
   `.../issues/<m>/comments` (Scope, Out of
   scope, Acceptance Criteria, Expertise, PRD references, Manual Test). No linked issue means a
   chat-originated task: judge against the PR summary and AGENTS.md.
4. CI: `gh api repos/DJPajares/formfuel/commits/<head sha>/check-runs` (`Quality gates` must pass).
5. Earlier reviews and comments: `.../pulls/<n>/reviews`, `.../pulls/<n>/comments` (inline) and
   `.../issues/<n>/comments` (general discussion), so you don't repeat resolved points.
6. Only the PRD sections the issue references, and the ADRs in `docs/decisions/` that the diff
   touches.

## 2. Load expertise

Always load `stack-expert`. Load `fitness-coaching-expert` for any product behavior or data-model
change. Also load the skill for each tag in the
issue's Expertise field. If the diff touches an area whose tag is missing, load it anyway:
`apps/web` screens means `ux-mobile-gym`; API routes, auth, migrations or logging means
`data-privacy`; service worker, Dexie, sync, live mode or food logging means `offline-sync`.
For an infrastructure-only change, an area can be reported as "not applicable" after a quick look;
it doesn't need a full checklist pass.

## 3. Review

Apply the `review-change` checklist (scope, acceptance, correctness, security, cost, domain,
rules) to the PR diff (`origin/main...pr-<n>` instead of `main...HEAD`). Then:

- Stack: every rule and anti-pattern in `stack-expert` that the diff touches.
- UX: if screens changed, the `ux-review` checks, at phone, tablet and desktop for each role.
- Privacy: if the API, auth, data model or logging changed, the `privacy-review` checks.
- Offline: if offline-capable writes changed, the `offline-sync` checklist.
- Tests: business rules, API authorization and sync idempotency have unit tests; no E2E unless asked.
- Docs: new env vars are in the app's `.env.example` and `docs/environment.md`; architecture changes have an
  ADR; the PR body has validation steps, any Post-merge action, and `Fixes #<m>` when the work is
  issue-backed.
- Simplicity: smallest change that meets the criteria; no unused parallel systems or speculative
  abstractions.

Verify each finding against the code before reporting it. You may run the repo's checks and
small throwaway scripts in a scratch directory to reproduce a finding (never in the repo tree).
Drop anything you can't tie to a file and line with a concrete failure scenario.

## 4. Verdict

- **Request changes:** any blocking finding: an unmet acceptance criterion, a correctness, data
  integrity, security or privacy bug, a broken AGENTS.md rule, failing CI, or out-of-scope work.
  If CI is still running, wait for it before giving a verdict.
  A latent bug counts as blocking when this PR's own code, comments or docs say the path is meant
  for use, or the next issue in the milestone depends on it.
- **Approve (recommend merge):** no blocking findings, CI green, mergeable.
- Non-blocking suggestions never change the verdict. Mark them "Optional".

## 5. Report

Write the review in this shape:

```
**Verdict: Approve** | **Verdict: Request changes**

<one or two sentences on what the PR does and why the verdict>

### Blocking
1. `path:line`: <defect>. <concrete failure scenario>. Fix: <smallest fix>.

### Optional
- `path:line`: <suggestion>.

### Checked
- Acceptance criteria: <n of m met; list unmet>
- CI: <Quality gates result> · Mergeable: <yes / no (conflict) / pending / merged>
- Areas: domain, stack, <ux / privacy / offline as applied>
- Needs a person: <manual tests not run, professional flags, Post-merge actions>
```

Leave out empty sections. If there is nothing to report, say so in one line under the verdict.

Post it as one PR review with event `COMMENT` (never `APPROVE` or `REQUEST_CHANGES`: the agent
acts as the owner's account, and the owner's merge is the human gate), ending with the footer:

```bash
gh api repos/DJPajares/formfuel/pulls/<n>/reviews -f event=COMMENT -F body=@"${TMPDIR:-/tmp}/review.md"
```

```
---
_Generated by [Claude Code](https://claude.ai/code)_
```

Post only when the user asked for the review, or as the final report of the review loop
(section 6); intermediate rounds aren't posted. A dry run, or a review of a merged or closed PR,
returns the text and posts nothing. When
running as a subagent, return the review text and let the caller post it. Then delete the local
`pr-<n>` branch.

## 6. Review loop (for the agent that opened the PR)

The owner should only have to approve and merge. Keep going until the PR is ready:

1. Wait for `Quality gates`. If it's red, fix the root cause first (never skip or disable a test).
2. Run a fresh `pr-reviewer` subagent on the PR (or this skill, where your tool has no subagents).
3. If the verdict is **Request changes**, fix every Blocking finding, plus Optional ones that are
   correct and cheap. Re-run the focused checks, commit and push (`ship-pr` steps 1–5 only, not its step 6), and go back to 1. A push that only applies Optional suggestions from an
   approving review doesn't need another round: wait for CI, then go to 5.
4. Handle every other review comment on the PR, from the owner or a bot: fix it or answer why
   not, replying on its thread. Resolve the thread with the GraphQL `resolveReviewThread` mutation
   (`gh api graphql`) where it works; where GraphQL is blocked, the reply is enough and the owner
   resolves it. Verify a bot's finding before acting on it.
5. Done when the reviewer approves, CI is green, there is no merge conflict and every comment is
   fixed or answered. Post the final report as one `COMMENT` review, then tell the owner the PR
   is ready.
6. Stop and ask the owner instead when a finding needs a product, scope or architecture decision,
   when the reviewer and you disagree after one exchange, or after 3 rounds that still request
   changes. Say what's blocking and what you need.
7. When the owner comments on the PR later, treat it as step 4 and run the loop again.
