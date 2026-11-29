---
name: ux-review
description: Use for a read-only UX review of a finished change, when the issue's Expertise includes ux or the diff touches apps/web screens or components.
---

Load the `ux-mobile-gym` skill. Review `git diff main...HEAD` against its Rules, Anti-patterns and
Checklist, against `docs/brand/README.md`, and against the PRD sections the issue references. Report
findings by severity with file:line and a concrete failure scenario (for example "on a 360 px
screen the Complete button sits under the timer bar"). Don't edit files. If nothing is wrong, say so
in one line.
