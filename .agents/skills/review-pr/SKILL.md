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
- Docs: new env vars are in `.env.example` and `docs/environment.md`; architecture changes have an
  ADR; the PR body has `Fixes #<m>`, validation steps and any Post-merge action.
- Simplicity: smallest change that meets the criteria; no unused parallel systems or speculative
  abstractions.

Verify each finding against the code before reporting it. You may run the repo's checks and
small throwaway scripts in a scratch directory to reproduce a finding (never in the repo tree).
Drop anything you can't tie to a file and line with a concrete failure scenario.

## 4. Verdict

- **Request changes:** any blocking finding: an unmet acceptance criterion, a correctness, data
  integrity, security or privacy bug, a broken AGENTS.md rule, failing CI, or out-of-scope work.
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

On GitHub, the `Claude review` job in `.github/workflows/quality.yml` runs this skill on every
same-repo, non-draft PR after `Quality gates` passes, and posts the verdict as a real review from
`github-actions[bot]`: **Approve** or **Request changes**. It never merges; the owner does.

Locally, the agent acts as the owner's account and GitHub blocks approving your own PR, so post
the report as one review with event `COMMENT`, ending with the footer:

```bash
gh api repos/DJPajares/formfuel/pulls/<n>/reviews -f event=COMMENT -F body=@review.md
```

```
---
_Generated by [Claude Code](https://claude.ai/code)_
```

Post only when the user asked for the review or the delivery loop (`start-task`) runs it. A dry
run, or a review of a merged or closed PR, returns the text and posts nothing. When
running as a subagent, return the review text and let the caller post it. Then delete the local
`pr-<n>` branch.
