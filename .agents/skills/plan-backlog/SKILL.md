---
name: plan-backlog
description: Use when turning PRD sections, a feature idea, or a gap report into GitHub issues. Produces issues in the AGENTS.md task structure with real Blocked-by relationships, after the user approves the list.
---

1. Read the PRD sections in question.
2. Avoid duplicates: search issues in every state (`gh issue list --state all --search "<keywords>"`)
   by keyword as well as by milestone.
3. Leave out work already in flight: open PRs, active branches, and agents already working on it.
4. Slice the work vertically: each issue delivers something verifiable and fits in one PR.
5. Draft every issue in the Task Structure. Resolve the suggested model per tool (Claude Code,
   Antigravity) from the models available now, and set Expertise from the areas the issue touches.
   - Reuse existing labels (`feature`, `bug`, `chore`, `docs`, `foundation`). Don't create new ones
     unless the user asks.
   - For operational or release steps (production config, billable resources, launches), say in
     Agent notes which steps need the user's confirmation or a spending cap.
6. Show the list (title · scope · blocked-by · expertise · labels · milestone · model), and create
   issues only after the user says yes.
7. Create the issues with `gh issue create` (milestone and labels set), add each to the FormFuel
   Project, then set `Blocked by` relationships through the issue dependencies API. Set Status
   `Todo` only on the first unblocked issue; the rest stay in `Backlog`.
8. Read the issues back to confirm milestones, labels, relationships and Status, and report the links.
