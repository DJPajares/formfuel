---
name: start-task
description: Use when the user gives a GitHub issue number or URL, or says "start the next task". Runs the issue-backed delivery loop from AGENTS.md end to end and stops for human review.
---

1. Fetch the issue and comments: `gh issue view <n> --comments`. Read its `Blocked by` relationships
   (Relationships panel, or `gh api repos/DJPajares/formfuel/issues/<n>/dependencies/blocked_by`).
   If a blocker is open, report it and stop.
   - "Start the next task" means the issue with Status `Todo` on the FormFuel Project board; if
     none, the lowest-numbered open issue with no open blockers in the earliest open milestone.
2. Set Status to `In Progress` on the Project board (`gh project item-edit`). Read the PRD sections
   the issue references, and only those. Load the skills named in its Expertise field (AGENTS.md "Expertise").
3. Branch check: not `main`, and no merged or closed PR on the branch. Create
   `<type>/<n>-<short-slug>` from an up-to-date `main`.
4. Implement only the Scope. Treat Out of scope as forbidden.
5. Run focused validation, then `review-change` and the expert reviews for the issue's Expertise
   areas, then the Manual Test via `verify-manually` if the issue has one.
6. Hand off to `ship-pr`. Once the PR is open and `Quality gates` has finished, run the
   `pr-reviewer` agent (or the `review-pr` skill) on it, fix every Blocking finding, and post the
   final review on the PR. Then set the issue's Status to `In Review`, set the next unblocked issue
   to `Todo`, and reply in AGENTS.md's Current/Next format.
