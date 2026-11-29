---
name: ship-pr
description: Use before every commit, push or PR. Enforces branch safety, writes the PR body, and links the issue.
---

1. `git branch --show-current` must not be `main`.
2. `gh pr list --head <branch> --state all --json number,state`: if any PR is MERGED or CLOSED,
   pull `main`, cut a new branch, and move the work there.
3. Commit with a Conventional Commit subject. Re-run checks 1–2, then push with
   `git push -u origin <branch>`.
4. Open or update the PR from `.github/pull_request_template.md`: Summary, `Fixes #<n>`,
   Validation steps, Post-merge action.
5. Confirm that the `Quality gates` check started and that the issue shows the PR under
   Development. Never merge, and never enable auto-merge.
6. After `Quality gates`, the `Claude review` job runs `review-pr` and approves or requests
   changes. Fix its Blocking findings. If the job was skipped (no `ANTHROPIC_API_KEY`), run the
   `pr-reviewer` agent locally and post its report as a `COMMENT` review.
