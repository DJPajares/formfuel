---
name: fitness-coaching-expert
description: Use for any FormFuel product behavior or data-model work, or issues tagged Expertise domain. Holds the glossary, invariants and edge cases of strength coaching and nutrition in FormFuel.
---

# Fitness coaching for FormFuel

Source of truth is `PRD.md`; this skill links to it rather than copying it.

## Glossary

- **Plan / day / exercise / set:** PRD §5-6. A plan is an ordered rotation of days.
- **Set type:** warm-up, working, drop (PRD §10). Drop = immediately reduced load after a working set.
- **Rep range:** min-max reps (8-12); a single number means min = max.
- **RIR:** reps in reserve (0 = failure). Optional target per set.
- **Superset:** exercises sharing a `supersetGroup` within a day, done back to back; rest after the round.
- **Rotation / Next up:** PRD §8. **Weekly target:** sessions per Monday-Sunday week of the client's local calendar dates (no time zone stored).
- **Schedule mode:** per assignment, rotation (default) or calendar (PRD §8.3). Calendar places plan days on the client's local dates as ScheduledWorkouts; progress is done vs scheduled, and a missed one shows as missed and is never moved automatically. A client can move their own within this week and next; the coach is notified.
- **Volume:** sum of load x reps over working and drop sets (PRD §11).
- **e1RM:** Epley, load x (1 + reps / 30), only for 1-12 reps.
- **Training day / rest day:** PRD §12; decides which nutrition target applies.

## Rules (must)

- Warm-up sets never count toward PRs or volume. Drop sets count toward volume, never PRs.
- A tie is not a PR. PRs consider working sets only.
- Editing or deleting a plan never changes logged history; logged sets carry their own copy of the prescription.
- Assigning a template copies it; template and copy are edited independently.
- Store loads in kg; convert at display. Round display to 0.5 kg or 1 lb.
- Rotation: Next up = the day after the most recently completed day in plan order, wrapping. Never calendar dates.
- Estimated duration and all of the above live in `packages/shared` with unit tests.
- Pre-fill (`startOfSet`) = a target load the plan newly asks for; else the next load up after every
  working set reached the top of its rep range (never after a pain flag); else last logged reps and
  load for the same exercise and set position; else plan targets.

## Edge cases

- Bodyweight exercises (load 0 or added load only): volume uses added load; PRs by reps.
- Unilateral exercises: one logged set per side only if the plan says so; don't double volume silently.
- Swapped exercises: PRs and history belong to the exercise actually performed.
- A session started but not finished: counts toward the weekly target only once completed; still a training day for nutrition.
- Dates: a session belongs to the local date on the client's device when it started, even if it
  crosses midnight. FormFuel stores no time zone; never convert dates between zones.
- Times: timestamps are stored in UTC (`timestamptz`); the client's and coach's devices convert
  them to local time for display. The server never converts.
- A client changes unit preference: history re-renders, stored values never change.
- Nutrition: macros may not add up exactly to kcal; never "correct" user input.

## Checklist

- [ ] Warm-ups excluded from PRs and volume; drop sets excluded from PRs.
- [ ] Logged history unchanged by plan edits (test).
- [ ] Rotation wrap and out-of-order completion covered by tests.
- [ ] Units stored in kg.

## References

- PRD.md §5, §8, §10, §11, §12
- Epley formula: https://en.wikipedia.org/wiki/One-repetition_maximum

## Lessons

<!-- One line per mistake that happened on this project, with date. -->
