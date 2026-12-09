# 0003. Several coaches per client, one plan at a time

- Status: Accepted · Date: 2026-12-09 · Decider: DJPajares
- PRD: §3 (roles and relationships), §19 (data model)

## Context

A client could have only one active coach (a partial unique index on `CoachClient`), and solo mode
applied only with no coach. People want to keep several coaches (real coaches, themselves, later an
AI coach) and choose whose plan they follow, switching any time. The owner decided that coaches are
not told about a switch: there is no paused state and no notice.

## Decision

- A client can have any number of active coach links (one per coach). The index becomes
  `CoachClient_one_active_link` on `(coachId, clientId)`.
- Each coach has their own plan for the client. `Assignment.coachId` names the plan's owner, and
  there is one active assignment per `(clientId, coachId)`. Weekly targets and nutrition targets
  get a `coachId` too, so one coach's targets never overwrite another's.
- `User.trainingWithId` is the client's private choice of whose plan drives their calendar, Today
  and nutrition targets. It resolves (shared `resolveTrainingWith`) to a valid choice, else the
  oldest active coach, else the user themselves in solo mode, else nobody.
- A coach only ever reads and writes their own plan and targets for the client; the client's own
  reads follow `trainingWithId`. Logs, PRs and history stay the client's, and every connected
  coach sees them, as before.

## Consequences

- Switching changes one column on the client's row, so it is instant and loses nothing.
- Every "current assignment" and target query is scoped by coach. New store code must pass the
  owner explicitly.
- A coach whose plan the client isn't following sees their sessions as planned or missed. That is
  the accepted cost of a private switch.
- Showing several coaches' plans on one calendar is possible later but not designed.
