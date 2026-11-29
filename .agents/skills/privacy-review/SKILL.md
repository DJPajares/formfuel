---
name: privacy-review
description: Use for a read-only privacy and access-control review of a finished change, when the issue's Expertise includes privacy or the diff touches apps/api routes, auth, packages/db migrations or logging.
---

Load the `data-privacy` skill. Review `git diff main...HEAD` against its Rules, Anti-patterns and
Checklist, and against PRD §3.6 and §20.3. Report findings by severity with file:line and a concrete
failure scenario (for example "coach B can read client A's sessions by changing the id in the
path"). List any item needing a qualified professional as a flag. Don't edit files. If nothing is
wrong, say so in one line.
