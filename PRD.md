# FormFuel: Product Requirements Document

**Status:** Draft as the product-requirements source for implementation
**Product:** FormFuel
**Category:** Fitness coaching (training and nutrition) for coaches and their clients
**Core idea:** **Plans your clients can follow mid-set. Adherence you can trust.**

This document defines the approved product. It is a requirements contract, not a claim that a
requirement has shipped. GitHub Issues (with the FormFuel GitHub Project board) tracks
implementation, status and known gaps. README and `docs/` describe setup and operations.
Implementation differences do not silently amend this contract; changes go through the Decision
Log (§22) using the `update-prd` skill.

---

# 1. Product Overview

FormFuel helps independent online coaches run training and nutrition plans their clients can follow
in seconds mid-set, so coaches see real adherence and clients stick with the plan.

Coaches today send plans as spreadsheets or PDFs and chase check-ins over chat. Clients log lifts in
one app (or not at all) and food in another, and in-gym logging is slow, fiddly and breaks when the
gym Wi-Fi drops. FormFuel's angle is that **the client's in-gym moment is the product**: one-tap
sets that work with zero signal, a glanceable day header (focus, target muscles, estimated
duration), and image-first form cues. The coach workspace exists to feed that moment and to read
back trustworthy adherence data.

## 1.1 Product Principles

- Speed in the gym beats completeness. Every in-workout action is one tap, reachable with one thumb.
- Never lose a logged set. Logging works offline and syncs later, silently.
- Glanceable first, detail on demand: static images before video, summaries before tables.
- The coach plans on the client's calendar (§8.3). A missed day shows as missed and never breaks
  the week.
- Keep the user in control: suggestions and pre-fills never silently change logged data.
- Dark-mode first, zero clutter. If a screen element doesn't help the next action, it goes.
- Every screen works on phone, tablet and desktop for every role. Device size never limits what a
  coach or client can do.

## 1.2 Target Users

- **Primary buyer: the coach.** An independent online or hybrid coach with roughly 5 to 30 clients,
  mostly strength and hypertrophy. Builds plans and reviews clients on a laptop, a tablet or a phone
  (for example on the gym floor between sessions).
- **Primary daily user: the client.** Trains in a commercial or home gym with a phone in one hand,
  60 to 120 seconds between sets, often on weak or no signal.
- **Not a solo tracker.** A client needs a coach to get a training plan and nutrition targets in
  FormFuel, though they can open and explore the app before connecting. A coach can also plan their
  own training (§19).
- **Not served in this version:** gyms and studios with many coaches, group classes, team sports,
  medical or rehabilitation programs.

First users are in **Singapore and the Philippines** (affects hosting region and privacy law, §20.3).

## 1.3 Major User Journeys

1. **Build:** a coach builds a plan of training days from the exercise library, with sets, rep
   ranges, rest, supersets, set types and form cues. Every plan is reusable.
2. **Invite and assign:** the coach invites a client by link or code; the client signs up, accepts, and the
   coach adds a plan to the client's calendar from a start date (§8.3).
3. **Train:** the client opens the app, sees "Next up" with the day's focus, muscles and duration,
   starts the workout and completes sets with one tap each, with rest timers starting by themselves,
   even offline. They finish with a summary of PRs and volume.
4. **Eat:** the client logs food by quick-add, a saved favorite or "copy yesterday" against
   training-day or rest-day calorie and macro targets.
5. **Review:** the coach sees each client's sessions, logged sets, adherence against target, notes,
   pain flags and food-logging days, and adjusts the plan.

## 1.4 Alternatives and Our Angle

| Alternative                                                                                                       | Falls short because                                                                                   |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Spreadsheets and PDFs over chat                                                                                   | No logging, no adherence data, edits are manual and error-prone                                       |
| [ABC Trainerize](https://www.trainerize.com/), [TrueCoach](https://truecoach.co/), [Everfit](https://everfit.io/) | Broad business suites; the in-gym client screen is one small part of them; calendar-based programming |
| Hevy, Strong (solo loggers)                                                                                       | Fast logging, but the coach relationship is missing or bolted on                                      |
| [MacroFactor](https://macrofactor.com/), MyFitnessPal                                                             | A separate app with separate data; the coach never sees it next to training                           |

Positioning is from public comparisons and general knowledge; confirm in coach interviews.
**The one differentiator:** the fastest, offline-proof in-gym logging for coached clients, which
produces adherence data a coach can trust.

## 1.5 Riskiest Assumptions

| Assumption                                                                       | Why it matters                                             | How we'll test it                                                                                     | Status |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------ |
| Coaches will move clients off their current tool or spreadsheets                 | No coaches, no clients, no revenue                         | 5 to 8 coach interviews, then a concierge pilot: port one coach's plans and run 3 clients for 2 weeks | Open   |
| A PWA can log sets offline and alert at the end of a rest timer on iPhone Safari | Web clients on iPhone depend on it until the native app    | Spike issue in the Foundation milestone (§21 Phase 1)                                                 | Open   |
| Clients keep logging food without a food database                                | Otherwise nutrition needs a paid or large food data source | Days logged per week in the pilot; target 5 of 7                                                      | Open   |
| One tap per set is fast enough that clients log every set                        | Adherence data is only as good as logging                  | Time 5 lifters on a real session; target under 2 s per set                                            | Open   |

# 2. Goals

## 2.1 Primary Goals

- A coach can go from a blank account to a client training on an assigned plan in under 15 minutes.
- A client can log a full session with one tap per set, with or without connectivity.
- A coach can see, per client per week, what was done against what was planned.
- A client can log a day of food in under 60 seconds once favorites exist.

## 2.2 Non-Goals for the Current Product

- Food database search or barcode scanning. A small built-in list of common foods (§12.3) is
  allowed: it ships with the app, works offline and calls no paid or external service.
- In-app payments, subscription billing or invoicing for coaches. Coach plans (§14.3) set client
  limits, but nothing is charged.
- Chat or messaging (in-context notes cover check-ins, §15).
- Wearables, progress photos, body measurements.
- Gyms, teams of coaches, group programming.
- AI-generated plans or AI plan import (Future Features Register, §17).

# 3. Technical Direction

## 3.1 Frontend

`apps/web`: Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui. Installable PWA with a
service worker (Serwist) for the app shell and an IndexedDB store (Dexie) for offline data and the
write queue (§20.1). Responsive for every role on phone, tablet and desktop (§4.3).

`apps/mobile` (Phase 5, §23): a native iOS and Android app built with Expo (React Native), for
coaches and clients, on the same API. It shares brand tokens, business rules, the typed API client
and messages with the web app, but not UI components (ADR 0004).

## 3.2 Backend

`apps/api`: a separate API built with **Hono** (TypeScript), Zod request and response validation,
OpenAPI documentation generated from the route schemas, and a typed client consumed by `apps/web`.
All reads and writes of product data go through the API. Business rules (PRs, volume, weekly progress,
estimated duration, day type) live in `packages/shared` as pure functions with unit tests, used by
both the API and the web app (for offline computation).

## 3.3 Platform (data, auth, storage, hosting)

- **Database:** Supabase Postgres, accessed only by the API through Prisma 8 (`packages/db`; Prisma 7 only
  runs the migrations, ADR 0005).
- **Auth:** Supabase Auth (email magic link and Google). The web app obtains the session; the API
  verifies the Supabase access token on every request.
- **Storage:** Supabase Storage for exercise images (public, read-only bucket).
- **Hosting:** Vercel, two projects (web and API), region Singapore (`sin1`); Supabase project in
  Singapore (`ap-southeast-1`). A development Supabase project first; production by later decision.

## 3.4 Tooling

pnpm workspaces and Turborepo; TypeScript 7, strict; Prettier; oxlint; `tsc --noEmit`; Vitest; Husky
with lint-staged; GitHub Actions for PR quality gates; Dependabot.

## 3.5 Repository Structure

```text
apps/
  web/        Next.js PWA (client and coach UI)
  api/        Hono API
  mobile/     Expo app for iOS and Android (Phase 5)
packages/
  db/         Prisma schema, migrations, generated client, seed
  shared/     Zod schemas, domain types, business rules (pure, tested)
  config/     Shared TypeScript and Prettier config
docs/         development, environment, decisions (ADRs), brand
.agents/      skills and agent roles for AI coding tools
```

## 3.6 Authentication

- Sign-in with email magic link or Google. No passwords stored by FormFuel.
- A user has one account and can hold two capabilities: **coach** (owns plans and clients) and
  **client** (can have several coaches and trains with one coach's plan at a time, or with their
  own in solo mode; they switch whenever they like, nothing is deleted and no coach is told).
- Every new account is a client and opens the client app directly (Today, Plan, Nutrition, Profile,
  Settings), even without a coach. Without a coach, screens that depend on a coach's plan or targets
  show an empty state with a way to connect by invite link or code (§14.1), and any past workouts
  and personal bests remain readable. When coaching ends, the client stays in the client app with
  their history readable and can connect with their next coach at any time.
- Nobody can make themselves a coach. The owner does it by hand for now, with a Pro or Plus plan (§14.3).
- Authorization is enforced in the API: a coach reads and writes only data of their own active
  clients; a client reads and writes only their own logs and reads only plans assigned to them.
- Row-level security is enabled on every table with no policies for the `anon` and
  `authenticated` roles, so the Supabase REST endpoints cannot read product data directly.

## 3.7 External Providers and Cost Boundaries

| Provider                                          | Used for                | Cost boundary                                                      |
| ------------------------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| Supabase                                          | Postgres, Auth, Storage | Free tier during development; production tier by decision          |
| Vercel                                            | Hosting web and API     | Hobby during development; Pro required once FormFuel is commercial |
| Video hosts (YouTube or Vimeo embeds, or Storage) | Optional exercise demos | Loaded only on tap; never prefetched                               |
| Expo (EAS)                                        | Building the native app | Free tier (15 builds a month per platform); paid tier by decision  |
| Apple and Google developer accounts               | Native app releases     | USD 99 a year; USD 25 once                                         |

No paid per-call providers (AI, maps, SMS) are in the MVP.

# 4. Design Requirements

## 4.1 Design Language

Dark-mode first. A light theme exists; by default it follows the system setting, and each device can
choose Auto, Dark or Light (account menu and Settings). High contrast, large
numerals for weights and reps, one accent color for the primary action, color reserved for meaning
(set types, PRs, pain flags). Visual muscle indicators on day cards and exercises. Details in
`docs/brand/README.md`.

## 4.2 UI Foundation

shadcn/ui components on Radix or Base UI primitives; Tailwind tokens from the design system doc.
Native semantics: actions are buttons, navigation is links.

## 4.3 Responsive Design

Every screen, for coaches and clients, supports three layouts with the same capabilities in each.
No feature is phone-only or desktop-only. This applies to the web app. The native app adds features
in steps (§23, Phase 5) and points to the web for the rest.

| Layout  | Width          | Typical devices                               | Shape                                                                    |
| ------- | -------------- | --------------------------------------------- | ------------------------------------------------------------------------ |
| Phone   | 360 to 767 px  | Phones, portrait                              | Single column, bottom navigation, sheets for secondary actions           |
| Tablet  | 768 to 1023 px | Tablets portrait and landscape, small laptops | Navigation rail, up to two panes (list and detail)                       |
| Desktop | 1024 px and up | Laptops and desktops                          | Sidebar, list and detail panes, content max width so lines stay readable |

- Client screens are designed phone-first (most training happens on a phone) and must work
  one-handed on a phone. On tablet and desktop they use the extra space (for example plan days in a
  grid, live mode with the exercise image beside the sets) without hiding anything.
- Coach screens are designed desktop-first (plan building is the heaviest task) and must be fully
  usable on a phone: plan builder, client list and client detail all work in one column, with
  reordering by buttons as well as drag.
- Users with both capabilities (a coach who trains, or solo mode) switch between coach and client
  views from the navigation on every layout.
- Layouts respond to width, not device type, and handle orientation changes and split-screen
  without losing state (an in-progress workout or unsaved plan edit survives a resize).
- In live workout mode, every tappable control is at least 48 x 48 px on every layout, with primary
  actions in the bottom half of the screen on phone and within thumb reach on tablet.

## 4.4 Navigation

- Client destinations: Today (Next up), Plan, Nutrition, Profile.
- Coach destinations: Clients, Plans, Exercises, Profile. Settings open from the account menu
  and hold settings only: units, theme and account in both views, plus the coach plan (§14.3) and
  solo mode in the coach view.
- The same destinations appear on every layout: bottom navigation on phone, a navigation rail on
  tablet, a sidebar on desktop. A coach-client view switch sits in the same place when a user has
  both capabilities.
- List and detail screens (coach clients, plans, exercises) show the detail beside the list on
  tablet and desktop, and as a pushed screen with a back action on phone.
- Live workout mode is full-screen with no navigation chrome; leaving it asks to confirm only if
  sets are unsaved locally (they never are, see §20.1, so this is a "Finish or keep going" choice).

## 4.5 Accessibility (target: WCAG 2.2 AA)

- Contrast meets AA in both themes, including disabled and secondary text.
- All actions are reachable by keyboard on the coach workspace; focus is always visible.
- Rest timer and set completion announce changes to screen readers (polite live region).
- Respect `prefers-reduced-motion`; no essential information conveyed by animation or color alone.

# 5. Core Concepts and Data Model

| Entity            | Key fields                                                                                                                                                                  | Notes                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| User              | id (Supabase auth id), displayName, unitPreference (kg or lb), locale, isCoach, trainingDaysPerWeek? (1 to 7), trainingWithId?, coachPlan (free, pro, plus)                 | One account; trainingWithId: whose plan they train with (private) |
| CoachClient       | coachId, clientId, status (invited, active, ended)                                                                                                                          | One active link per coach and client; a client can have several   |
| Invite            | token, coachId, expiresAt, acceptedByUserId                                                                                                                                 | Single use, expires in 14 days                                    |
| Exercise          | name, primaryMuscles[], secondaryMuscles[], equipment, imagePath, videoUrl?, defaultCues[], ownerCoachId?                                                                   | `ownerCoachId` null = global library                              |
| Plan              | ownerId, title, description, isTemplate, frequency (strict, flexible), weeklyTarget, weeklyTargetMax?, suggestedWeekdays[]                                                  | A client's calendar is a plan copy (§8.3)                         |
| PlanDay           | planId, position, title, description, muscleTagsOverride?, isOneOff                                                                                                         | A one-off day is never in rotation or quick fill (§8.5)           |
| PlanExercise      | planDayId, position, exerciseId, supersetGroup?, restSeconds, cues[]                                                                                                        | Same `supersetGroup` within a day = superset                      |
| PlanSet           | planExerciseId, position, setType (warmup, working, drop), repMin, repMax, targetLoad?, targetRir?                                                                          |                                                                   |
| Assignment        | planId, clientId, scheduleMode (rotation, calendar), position, startsOn, lengthWeeks?, lengthSessions?, startedAt?, endedAt?                                                | A block (§8.5): one current per client, others queued or ended    |
| ScheduledWorkout  | id (client-generated), assignmentId, planDayId, localDate                                                                                                                   | Calendar mode only (§8.3); a date can hold more than one          |
| WorkoutSession    | id (client-generated), clientId, assignmentId?, planDayId?, scheduledWorkoutId?, localDate, startedAt, completedAt?, readiness?                                             | `scheduledWorkoutId` is set when started from a scheduled workout |
| LoggedSet         | id (client-generated), sessionId, exerciseId, swappedFromExerciseId?, position, setType, reps, loadKg, completedAt                                                          | Records what was done, with prescribed targets copied in          |
| Note              | authorId, subject (planDay, planExercise, session, loggedExercise), kind (note, pain, substitution, check-in), body                                                         |                                                                   |
| NoteReply         | noteId, authorId (the coach), body, seenAt                                                                                                                                  | One per coach and note                                            |
| NutritionTarget   | clientId, setById, dayType (training, rest), kcal, proteinG, carbsG, fatG, effectiveFrom                                                                                    |                                                                   |
| FoodEntry         | id (client-generated), clientId, localDate, name, kcal, proteinG, carbsG, fatG                                                                                              |                                                                   |
| FavoriteMeal      | clientId, name, kcal, proteinG, carbsG, fatG                                                                                                                                |                                                                   |
| NutritionSettings | clientId, coachId, level (check_in, portions, calories_protein, full)                                                                                                       | One per coach and client, like targets (§12.3)                    |
| MealPick          | clientId, coachId, name, kcal, proteinG, carbsG, fatG                                                                                                                       | A coach's one-tap meal suggestion (§12.3)                         |
| NutritionCheckIn  | id (client-generated), clientId, localDate, result (under, on_plan, over), proteinHit                                                                                       | Synced like FoodEntry (§12.3)                                     |
| FuelMenuItem      | id (client-generated), clientId, coachId, slot, dayType (any, training, rest), addedBy (coach, client), name, kcal, proteinG, carbsG, fatG, prepNote?, recipeUrl?, position | Modular meal-plan option, synced offline (§12.4)                  |

**Invariants**

- Editing or deleting a plan never changes logged history: a LoggedSet keeps its own exercise,
  set type, reps, load and a copy of the prescribed targets.
- Adding a plan's workouts to a client's calendar (§8.3) copies them into the client's calendar,
  owned by the coach; editing the copy does not change the source or any other client's
  calendar, and vice versa.
- Warm-up sets never count toward PRs or volume (§11).
- Loads are stored in kilograms; display converts to the user's unit.
- Client-generated ids (UUIDv7) make every offline write idempotent: replaying a sync never
  duplicates a set, session or food entry.
- Ending a coach relationship never deletes the client's logs; the coach loses access.
- Moving or removing a scheduled workout never changes logged sessions. A session whose scheduled
  workout is removed keeps its data and loses only the link.

# 6. Coach Plan Builder

## 6.1 Behavior (amended 2026-12-18)

- A plan has a title, description, block settings and an ordered list of days. Block settings
  are on hold with §8.5 and hidden in the builder; only the suggested weekdays are used (§8.3).
- **Block settings:** days per week and frequency. **Strict** means exactly that many sessions a
  week (1 to 7). **Flexible** means a range (for example 3 to 5). The plan also keeps suggested
  training weekdays for calendar mode, pre-filled from the days per week (2: Tue, Fri; 3: Tue, Thu,
  Sat; 4: Mon, Tue, Thu, Fri; 5: Mon, Tue, Wed, Fri, Sat; 6: Mon to Sat; 7: every day) and editable.
- A day has a title (for example "Shoulder Day"), optional description, and ordered exercises.
- An exercise entry has ordered sets, rest in seconds (default 90), optional superset group, and
  form cues (pre-filled from the exercise's default cues, editable).
- Each set has a type (warm-up, working, drop), a rep range (min and max, or a single number), and
  optional target load and target RIR.
- Quick actions: add N sets of the same shape, duplicate a day, reorder by drag or by move up and
  down buttons (keyboard accessible).
- **Schedule:** the plan's times a week and suggested weekdays, set together in the builder. They
  fill the calendar when the plan is added to one (§8.3).
- The days are called workouts in the UI. They run in order and then repeat.
- Plans save as drafts automatically. There are no templates: adding any plan to a calendar copies
  its workouts, so every plan is reusable. "Duplicate" makes an independent copy titled
  "<title> (Copy)". Plans saved as templates before this change show as ordinary plans.
- Empty state: "Create a plan". New plan offers a blank plan or a copy of an existing one. Error
  state: unsaved changes are kept locally and retried.

## 6.2 Acceptance

- A coach can build a 4-day plan with supersets and mixed set types without leaving the builder.
- A plan can be added to two clients' calendars and each copy edited independently.
- Reordering works by keyboard alone.

# 7. Exercise Library and Visuals

## 7.1 Behavior

- A seeded global library of common strength exercises, each with a clean static image or
  illustration, primary and secondary muscles, equipment and default form cues.
- Coaches can add their own exercises (visible only to them and their clients).
- In plans and live mode the image and cues show by default; an optional "Watch demo" loads the
  video only when tapped and never autoplays with sound.

## 7.2 Acceptance

- Every seeded exercise has an image, at least one primary muscle and at least one cue.
- No video bytes are requested until the user taps "Watch demo".

# 8. Client Plan Overview and Calendar

## 8.1 Behavior

- Today screen shows **Next up**: the day title, description, target muscle tags (for example
  "Shoulder Day: Side Delts, Rear Delts, Traps"), estimated duration, and this week's progress
  ("2 of 4 sessions").
- Next up is today's scheduled workout (§8.3). A client may start any other day instead. Rotation,
  where Next up followed the last completed day, was removed on 2026-12-28.
- The week runs Monday to Sunday by the client's own calendar dates: each session keeps the date
  on the client's device when it started, and FormFuel stores no time zone. Time logs
  (started, completed, logged-at) are stored in UTC, and each viewer's device converts them to its
  own local time for display. Missing a day changes
  nothing except the weekly count.
- **Estimated duration** = for each set, 40 s (working or drop) or 30 s (warm-up), plus its rest
  (after a superset group, the rest applies once per round), plus 60 s per exercise for setup,
  rounded to the nearest 5 minutes. Computed in `packages/shared`.
- Plan screen lists all days as scannable cards with the same header information.

## 8.2 Acceptance

- Next up shows today's scheduled workout until it is done, and none on a rest day.
- Estimated duration matches the formula in unit tests for plans with supersets and warm-ups.

## 8.3 Calendar Mode

Planning is calendar-only: the simple model below.

- Each client has one **calendar**. The coach (or a solo user) plans by putting workouts on dates.
- A **plan** (a block) is a reusable set of workouts the coach builds in the library (§6).
  **Adding a plan** to a client's calendar is a one-time spread: the coach picks the plan, a start
  date (today or later), training weekdays (pre-filled from the plan's suggested weekdays) and a
  how many times the plan repeats (default once, up to 100 workouts at once). The plan's workouts fill
  the training days in order, each repeat after the last, so a plan lasts as long as its sessions
  take: weeks or months. Workouts already on those dates that aren't done are replaced. The plan is
  not kept as part of the client's calendar afterwards.
- **Repeating weeks:** the coach can repeat a calendar's last 1, 2 or 4 weeks: the same workouts on
  the weekdays they were planned on, in the weeks after its last workout, or from next week on when that has passed.
  The dates are shown before they are added, and nothing already planned changes.
- **Single sessions:** on any date from today on, the coach can add a new, empty session, a
  workout already on the client's calendar, or one workout from any of their plans.
- The calendar stores sessions, not plans: every date holds its own copy of its workout. The coach
  opens one session from the calendar and edits only it (title, notes, exercises, sets) in the same
  exercise editor the plan builder uses. Editing or removing a session never changes another date
  or the library plan. A session the client has started or finished stays as they have it.
- The coach edits single dates: move, remove, or edit exercises. A date can hold more than one
  workout, shown in order. Tablet and desktop show a month grid; phone shows a week-by-week list.
  Every action has a non-drag alternative. Only the coach (or a solo user) changes the calendar,
  except for a client moving their own workout:
- **Client moves a workout:** a client can put a workout that isn't started or done on another day of
  this week or next, from today on. That covers a workout planned within the last 7 days, so a
  missed Sunday can be moved on Monday. It shows the day it was moved from to both, the client can
  undo it, and the coach is notified and can still change it. Its exercises stay the coach's to edit.
  Moving needs a connection.
- A copied workout is tidied away 8 weeks after every date it's on is done, so recent weeks can be
  repeated; logged history keeps its title.
  A missed workout keeps its copy, so it can still be done late.
- From the Plans list, "Add to calendar" opens the chosen client's calendar with that plan picked.
  Adding a plan puts copies of its workouts on the calendar and never creates a separate plan for
  the client.
- Dates are the client's own calendar dates; no time zone is stored (§5).
- **Client Today:** Next up is today's scheduled workout. With nothing scheduled today, Today shows
  a rest day and the next scheduled date. The client can still start any workout on their calendar.
- A scheduled workout counts as done when a session started from it is completed, on any date. A
  past scheduled workout with no completed session shows as **Missed** to the client and the
  coach; it is never moved automatically. The client can still do it late from the week view,
  or move it.
- **This week's progress** is completed out of scheduled for Monday to Sunday ("2 of 3 done").
- Today works offline: the client's schedule for this week and next is cached on the device.
- Week-to-week progression (heavier weeks, then a deload) is not part of the calendar.

## 8.4 Calendar Acceptance

- Adding a 3-workout plan on Mon, Wed, Fri for 4 weeks creates 12 scheduled workouts: workouts 1,
  2 and 3 each week.
- Editing a session on a client's calendar changes that date only: other dates of the same workout
  and the library plan stay unchanged.
- A new session added on a date starts empty and can be filled from the calendar.
- Completing Wednesday's workout on Thursday marks it done, with the session dated Thursday.
- A scheduled date that passes without a completed session shows as Missed and is not moved.

## 8.5 Programs and Blocks

**Removed (2026-12-28), on hold since 2026-12-02:** replaced by the simple calendar (§8.3). Neither
the app nor the API has any of this now. The database columns stay, and this section and the code
history keep the design, so it can be rebuilt later.

- A client's **program** is a timeline of **blocks**. A block is one assignment: the client's own
  copy of a plan, with a start date, a length and a schedule mode (rotation or calendar). One block
  is **current**; finished blocks are **ended** and stay as read-only history; later blocks are
  **queued**. A coach changes training style by adding a block, never by editing history.
- **Adding a block** (coach, or a solo user for themselves): start from a library plan, a copy of one
  of the client's blocks, or blank. Defaults: starts after the last block; length from the plan
  (weeks for strict, sessions for flexible); schedule mode rotation. "Start next Monday" instead
  ends the current block on Sunday and moves queued blocks back.
- **Length:** in weeks (ends on the Sunday of its last week) or in completed sessions (ends when the
  last one is completed). The next queued block becomes current the day after a weeks block ends,
  or right after the last session of a sessions block. With nothing queued, the current block keeps
  going and the coach sees "Program ends this week" or "No block queued" under Needs you.
- **Fit check:** a client can have a number of days a week they can train (set by the client or the
  coach). A block fits when its days per week (strict) or its lowest day count (flexible) is no more
  than that number. A block that doesn't fit can't be added until the coach picks another block or
  changes the client's days. With no number set, there is no check.
- **Calendar blocks:** quick fill places the block's days on the plan's suggested weekdays for the
  block's length. For a flexible block the coach picks a day count in its range first. The coach can
  then change single dates as in §8.3.
- **Weekly pace (rotation):** the weekly target is the block's days per week (strict) or its lowest
  day count (flexible). Today shows done of target with the days left in the week (Monday to
  Sunday). When the sessions left exceed the days left, Today shows a "behind" notice. A finished
  week under target counts as missed sessions in the digest (§18), and the coach sees the client
  under Needs you.
- **Single-date changes:** the coach can swap the workout on one date for another day of the block,
  or add a **one-off workout** built for that date only. A one-off day belongs to the block's plan
  copy but never takes part in rotation or quick fill. In rotation mode a dated one-off is Next up on
  its date and doesn't move the rotation.
- **Deload week:** "Make deload week" adds a 1-week block after the current one (or from next
  Monday) that copies the current block's days with working and drop sets cut by a third (rounded
  down, at least 1) and target RIR raised by 2. Warm-ups and loads stay as they are.
- **Extend:** the coach can extend the current block by a week (or by its days per week in
  sessions), and change the start, length or order of queued blocks, or remove them.
- Sessions keep their block link. Ending, extending or removing a block never changes logged history.
- Running two blocks at the same time (for example lifting plus conditioning) and week-to-week
  progression inside a block are future features (§17).

## 8.6 Programs and Blocks Acceptance

Removed with §8.5.

- Assigning the same library plan to two clients gives each a separate copy; editing one never
  changes the other or the library plan.
- A 6-week block started Mon 16 Nov ends Sun 27 Dec, and the queued block is current on Mon 28 Dec.
- A 12-session flexible block ends when the 12th session is completed, and the next Next up is the
  queued block's day 1.
- "Start next Monday" ends the current block that Sunday and moves the queued blocks back by the new
  block's length.
- A strict 5-day block can't be added for a client who trains 4 days a week.
- In a strict 4-day rotation block, a client with 1 session done and 2 days left in the week sees the
  behind notice.
- A one-off workout never appears as Next up in rotation except on its date.
- A deload week of a block with 4 working sets gives 2 sets (4 cut by a third, rounded down) at RIR +2.

# 9. Active Workout Execution (Live Mode)

## 9.1 Behavior

- Starting a day opens full-screen live mode showing the current exercise, its image and cues,
  and its sets.
- Each set row is pre-filled with the client's last logged reps and load for that exercise and set
  position; if none, with the plan's target. Values are editable with large steppers.
- **Next weight:** two things come before last time's load, each with its reason shown and one tap
  back to last time's load. First, a target load that differs from what the plan asked for the
  last time the exercise was done. Otherwise, the next
  load up when every working set reached the top of its rep range last time, unless pain was
  flagged that time, the plan sets a load for an exact number of reps, or the step is large for the
  load. Nothing is logged until the client completes the set.
- **Load logging standard:** clients and coaches log what they read off the equipment, labeled
  right on the load field: total weight (bar + plates) for barbells, EZ-bars and trap bars; weight
  of one bell (`each`) for dumbbells and kettlebells; stack weight for pin-loaded machines and
  cables; total plates for plate-loaded and Smith machines; added external load only (`0` when
  unweighted) for bodyweight exercises.
- One tap on the set's check button completes it, saves it locally, and starts the rest timer.
- The rest timer counts down in a persistent bar, can be extended (+15 s) or skipped, vibrates and
  alerts at zero where the platform allows, and keeps time correctly after the screen locks.
- In the native mobile app, an active workout also surfaces as an iOS Live Activity (Lock Screen +
  Dynamic Island) and an Android ongoing live notification showing current exercise, set progress,
  and rest timer countdown (dismissed on finish, discard, restart, or sign-out; never shows
  readiness, soreness, pain flags, notes, or nutrition data per §20.3).
- Supersets advance between grouped exercises before starting rest.
- **Swap:** replace an exercise for this session with another exercise (suggested by shared primary
  muscles); the logged sets record the original exercise.
- Finishing shows a summary: duration, sets completed vs planned, total volume, and PRs (§11).
- From the workout summary, workout history, and Progress screen, clients can share a workout or
  progress summary on social media or group chats (Muscle Map, transparent Story Sticker, Gym
  Receipt, Fun Weight comparison, Arcade Quest, and Streak themes; Story 9:16, Post 4:5, Square
  1:1, Sticker PNG, and copyable text formats; privacy toggles to hide weights, exercises, or coach
  credit). Readiness, soreness, pain flags, notes, and nutrition logs are never included (§20.3).
- Leaving the app or reloading resumes the session exactly where it was.

## 9.2 Acceptance

- With the device in airplane mode, a client can complete a full session and see it on the coach's
  view within 1 minute of reconnecting.
- Completing a set takes one tap when the pre-filled values are correct.
- Reloading the page mid-session loses no completed sets and restores the rest timer.

# 10. Set Tagging

## 10.1 Behavior

Each planned and logged set has a type: warm-up, working or drop. Types are shown with a short
label and color, and can be changed in live mode before or after completion.

## 10.2 Acceptance

- Changing a logged set from working to warm-up removes it from volume and PR calculations.

# 11. PRs and Volume

## 11.1 Behavior

- **Volume** for a session = sum of logged load x reps over working and drop sets (no hidden
  multiplier for dumbbells or unilateral exercises). Warm-ups are excluded.
- **PRs** per exercise consider working sets only and stay in the logged load unit (e.g. per
  dumbbell): heaviest load for any reps, best estimated 1RM (Epley: load x (1 + reps / 30), for
  sets of 1 to 12 reps), and most reps at a given load.
- The workout summary lists new PRs; exercise history shows PR markers.

## 11.2 Acceptance

- Unit tests cover warm-up and drop exclusions, the 12-rep cap and ties (a tie is not a PR).

# 12. Nutrition: Calorie and Macro Counter

## 12.1 Behavior

- The coach (or a solo user) sets two targets: training day and rest day (kcal, protein, carbs, fat).
- A day is a **training day** if the client completed or started a workout that local date;
  otherwise a rest day. In calendar mode (§8.3), a date with a scheduled workout is also a
  training day. The client can override the day type for that date.
- Logging: **quick-add** (name optional, kcal and macros), **favorites** (save any entry or a set of
  entries as a meal, add with one tap) and **copy yesterday** (copies all of yesterday's entries).
- Today shows remaining kcal and macros as simple bars. Entries can be edited or deleted.
- Works offline with the same queue as workouts.

## 12.2 Acceptance

- Copy yesterday on an empty day reproduces yesterday's totals exactly.
- Completing a workout switches today's target to the training-day target.

## 12.3 Low-Effort Logging (amended 2026-12-12)

Heavy logging makes clients stop, so most meals take one or two taps and nobody has to know
their numbers.

- **Tracking level**, set per client by the coach (or by a solo user): **check-in only** (one tap
  a day: under, on plan or over, plus "hit protein?"; no food log), **hand portions** (totals shown
  as palms, cupped hands and thumbs), **calories and protein** (the default) or **full macros**.
  The client follows the level of the coach whose plan they train with.
- **Tap to add**: the client's usual meals for the time of day (named entries logged in the same
  meal window on two or more days in the last four weeks) and meals the coach picked for them.
- **Log a meal**: a built-in list of common foods with ½, 1, 1½ or 2 servings, a plate measured in
  hand portions, or typed numbers (only the fields the level tracks).
- Every log is still stored as kcal and macros (hand portions and list foods are estimates), so
  targets, totals and the coach's views work at every level. A day with an answered check-in
  counts as a food-logging day.

## 12.4 Modular Fuel Menu & Workout Pairing (amended 2026-12-31)

Nutrition drives 70–80% of results, so FormFuel pairs proactive, low-effort meal planning directly
with training rather than hiding nutrition in a passive counter:

- **Fuel Menu:** instead of rigid 7-day dated recipes, each client has a collaborative modular menu
  of go-to meals grouped by slot (`breakfast`, `lunch`, `dinner`, `snack`, plus training-day
  `pre_workout` and `post_workout`) and tagged for `any`, `training`, or `rest` days.
- **Collaborative & offline-first:** the coach seeds meals for a client, and the client can add,
  edit, favorite, or swap meals freely (or self-manage in solo mode). Items carry name, macros, an
  optional short prep note, and an optional external recipe link (opened on tap, never prefetched),
  synced offline with client-generated UUIDv7 ids and last-write-wins.
- **1-tap Eat & Shuffle:** tapping **Eat** logs a `FoodEntry` copy of the meal offline-first
  (editing or deleting a menu item never changes logged history). Tapping **Shuffle** cycles
  through options in that slot, highlighting the best fit for the remaining calorie and protein
  budget. Works across all four tracking levels (§12.3).
- **Promoted onto Today & Workout Summary:** Today pairs **Next up** with **Today's Fuel** using a
  calm **Twin-Ring** (Fuel outer ring, Form inner ring), a pre-workout fuel cue on training days,
  the next Fuel Menu slot with 1-tap Eat/Shuffle, and calm Protein Hit / Full Form + Fuel Day
  badges. The Post-Workout Summary includes a **Refuel Your Lifts** card with 1-tap logging of a
  post-workout or next meal pick. Nutrition data never appears in social share cards, Live
  Activities, URLs, or logs (§20.3).

# 13. Coach Client View

## 13.1 Behavior

- Client list with, per client: sessions this week vs target, last session date, open pain flags,
  food-logging days this week. Clients who need the coach come first, with the reason: a pain flag
  to review, no plan, a calendar with nothing left on it, no workout for 7 days or more, or a
  calendar with nothing planned after the coming 7 days. From there one tap adds a plan or repeats
  the last weeks (§8.3).
- Client detail: assigned plan, session history with logged sets vs prescribed, PRs, notes and pain
  flags, readiness history, nutrition totals by day.
- For a client with a calendar (§8.3), "sessions this week vs target" reads done vs scheduled, and
  missed workouts are listed. The client detail shows the calendar with done, missed and upcoming
  workouts, and the coach edits the schedule there.

## 13.2 Acceptance

- A coach cannot open or query any data of a client who is not their active client (API test).

# 14. Invites and Relationships

## 14.1 Behavior

- A coach creates an invite (optionally with the client's name) and sends it however they like. It
  is one short code and a link that holds the same code, so it works the same on the web, Android
  and iPhone: opening the link, or typing the code on the web or in the app, leads to sign-up or
  sign-in and an accept screen stating what the coach will see.
- Accepting creates an active CoachClient. Either side can end it; the client keeps their history.
- A coach's Profile holds what they choose to share: headline, where and how they coach (online,
  in person or both), whether they're taking new clients, a short bio, specialties, experience,
  check-ins, languages and certifications. Empty parts stay hidden. The accept screen shows it,
  and so does the client's Profile under their coach. It never shows counts or client data, and
  there is no public link or coach directory.

## 14.2 Acceptance

- An invite works once, by link or code, and expires after 14 days.
- A code typed in small letters, with spaces or without its dash still works.

## 14.3 Coach Plans

- Everyone starts on Free, which is a client account. Coaching needs Pro (up to 15 clients) or Plus (up
  to 50); both have every feature.
- There is no way to pay for a plan yet, so the app only shows a coach which plan they're on, in
  coach Settings. The owner makes someone a coach and changes their plan by hand in the database (`docs/development.md`).
  No prices are shown until billing exists.
- The count is connected clients, also those training with another coach's plan, so it never tells a
  coach about a private switch (§5). A coach's own solo training doesn't count.
- At the limit, only making a new invite stops, and the invite screen says why. Existing clients,
  also over the limit after a move to a smaller plan, are never affected, and an invite already sent
  still works. A coach moved back to Free keeps their clients the same way.
- Being connected is how a client has access: a coach invites someone once they have paid, and ends
  the relationship when they stop. FormFuel doesn't track or take that payment.

# 15. In-Context Feedback (Notes and Pain Flags) — should-have

## 15.1 Behavior

Lightweight notes attached to a plan day, a plan exercise, a session or a logged exercise. Kinds:
note, pain flag, substitution, coach check-in. Pain flags are highlighted for the coach until
acknowledged.

The coach can answer a client's note or pain flag: one reply per coach, with a tap on a quick reply
or in their own words, which they can change or take back. Answering a pain flag acknowledges it, and
taking that answer back opens the flag again.
The newest reply waits at the top of the client's Today for up to 14 days, until they put it away or
open the workout. It also stays under the note in that workout. A client doesn't answer a reply: it
isn't a chat (§2.2). Notifications say that there is a note, a pain flag or a reply, never what it
says, and open the workout it is about.

## 15.2 Acceptance

- A pain flag added offline mid-session appears on the coach's client list after sync.
- A coach sees only their own replies. The client sees every coach's.
- After coaching ends, the coach can't read or write replies; the client keeps them.

# 16. Quick Readiness Pulse — should-have

## 16.1 Behavior

On the workout overview, before starting, an optional 3-second check: energy (1 to 5) and soreness
(1 to 5), each one tap. It shares one card with the optional "Where are you training?" (one of the
client's gyms, or somewhere else), and never shows between the sets. Stored on the session and
charted for the coach.

## 16.2 Acceptance

- The pulse never blocks starting a workout: "Start workout" is always visible, and starting without
  answering skips it.

# 17. Future Features Register

| Feature                                                   | Why deferred                                     | Compatibility to preserve now                                 |
| --------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| Food database and barcode scanning                        | Cost and complexity; test quick-add first        | FoodEntry keeps a nullable source reference                   |
| AI plan import (paste a spreadsheet or PDF)               | Not needed to prove the core loop; per-call cost | Plans are created through API endpoints an importer can reuse |
| Billing for coach plans (§14.3), in the app or on the web | Validate willingness to pay first                | Count active clients per coach cheaply                        |
| AI coach for clients, as a client subscription            | Needs billing and tested safety rules            | A client's plan always has one owner                          |
| Chat or messaging                                         | Notes cover check-ins for now                    | Notes have authors and subjects                               |
| Wearables, progress photos, body measurements             | Scope                                            | None                                                          |
| Multi-coach teams and gyms                                | Scope                                            | CoachClient stays a separate table                            |
| Weekly adherence digest by email                          | Needs an email provider                          | Adherence is computable per week                              |
| Concurrent blocks (for example lifting + conditioning)    | One block at a time covers most coaching first   | Blocks are separate assignments with their own plan copy      |
| Week-to-week progression inside a block                   | Scope; deload weeks and new blocks cover phases  | Blocks keep a length in weeks                                 |

# 18. Weekly Adherence Digest — should-have

## 18.1 Behavior

In the coach workspace, a weekly view per client: sessions done vs target (done vs scheduled in calendar mode, with missed workouts), PRs, pain flags,
readiness trend and food-logging days. (Email delivery is a future feature.)

## 18.2 Acceptance

- The digest for a past week is stable: later edits to the plan do not change it.

# 19. Solo / Self-Coached Mode — should-have

## 19.1 Behavior

A coach can also act as their own coach: build or copy a plan, add it to their own calendar, set their
own nutrition targets. Same data model (the user is both coach and client). Solo is one more plan
the client can switch to: it is in effect while they train with their own plan.

## 19.2 Acceptance

- A solo user can later accept a coach invite; their history stays and becomes visible to the coach
  only after acceptance.

# 20. Cross-cutting Requirements

## 20.1 Offline

- The app shell and the active plan are cached for offline use after first load.
- All client writes (sets, sessions, notes, readiness, food) are written to the device first
  (IndexedDB on the web, SQLite in the native app), then queued for sync. The UI never waits on the
  network to confirm a tap.
- Sync sends batches to an idempotent API endpoint, retries with backoff, and resumes after reload.
- Conflicts: the latest `updatedAt` wins per record; deletes are soft until synced.
- A small status indicator shows "Saved on this device" while offline and "Saving…" while a change is
  pending. Saved is the normal state and shows nothing. No blocking errors offline.

## 20.2 Internationalization

next-intl with English at launch; no hard-coded user-facing strings; units (kg or lb) per user.

## 20.3 Security and Privacy

- Applicable law for first users: Singapore PDPA and Philippine Data Privacy Act of 2012.
- Readiness, soreness and pain flags are treated as sensitive health-adjacent data: visible only to
  the client and their active coach, never used for advertising, never in URLs or logs.
- Clear consent at invite acceptance about what the coach sees; data export on request.
- Anyone can delete their account in the app (Settings, or Welcome when they have no role). It
  removes their data and the plans they made; their clients keep their own logs. A custom exercise
  a client was given keeps its name, muscles and equipment, out of every library. The sign-in itself
  stays while the Supabase project is shared with other apps.
- Privacy notice and consent wording need review by a qualified professional before launch.

## 20.4 Performance budgets

- Live mode interactions respond in under 100 ms on a mid-range phone.
- Today screen usable within 2 s on a repeat visit, including offline.

## 20.5 Analytics

Measure the success criteria (§24) with first-party events stored in Postgres; no third-party
analytics in the MVP.

# 21. Current Approved Scope

## Core

Coach plan builder (§6), exercise library with images (§7), client overview and calendar (§8), live
mode (§9), set tagging (§10), PRs and volume (§11), nutrition (§12), coach client view (§13),
invites (§14), offline (§20.1).

## Supporting

Auth (§3.6), i18n foundation, dark-first design system, PWA install.

## Approved Extensions

Should-haves: notes and pain flags (§15), readiness pulse (§16), optional video (§7), weekly
adherence digest (§18), solo mode (§19).

Native app for iOS and Android, for coaches and clients (§3.1, §23 Phase 5).

# 22. Decision Log

| Date       | Decision                                                                                                                                  | Status                | Why                                                                                                                                                                 | Sections affected                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 2026-11-29 | PWA first; native only if the iPhone spike fails                                                                                          | superseded 2026-12-23 | User choice; one codebase                                                                                                                                           | 3.1, 1.5                                       |
| 2026-11-29 | Audience: coaches and clients together; solo mode as should-have                                                                          | approved              | User choice                                                                                                                                                         | 1.2, 19                                        |
| 2026-11-29 | Rotation scheduling, no calendar dates                                                                                                    | superseded 2026-12-02 | User choice; solves "missed day breaks the week"                                                                                                                    | 8                                              |
| 2026-11-29 | Monorepo (pnpm + Turborepo) with a separate API                                                                                           | approved              | User choice                                                                                                                                                         | 3.2, 3.5                                       |
| 2026-11-29 | API framework: Hono                                                                                                                       | approved              | Chosen by agent at user's request; see ADR 0001                                                                                                                     | 3.2                                            |
| 2026-11-29 | GitHub Issues and GitHub Projects as tracker                                                                                              | approved              | User choice                                                                                                                                                         | AGENTS.md                                      |
| 2026-11-29 | AI tools: Claude Code and Antigravity                                                                                                     | approved              | User choice                                                                                                                                                         | AGENTS.md                                      |
| 2026-11-29 | Hosting in Singapore; PDPA and PH DPA apply                                                                                               | approved              | First users in SG and PH                                                                                                                                            | 3.3, 20.3                                      |
| 2026-11-29 | Wedge: independent online coaches with 5 to 30 strength clients                                                                           | assumed               | Idea Brief suggestion                                                                                                                                               | 1.2                                            |
| 2026-11-29 | Weekly adherence digest                                                                                                                   | assumed               | Idea Brief suggestion                                                                                                                                               | 18                                             |
| 2026-11-29 | Invite links as growth loop                                                                                                               | assumed               | Idea Brief suggestion                                                                                                                                               | 14                                             |
| 2026-11-29 | Freemium per active client (billing later)                                                                                                | assumed               | Idea Brief suggestion                                                                                                                                               | 17                                             |
| 2026-11-29 | English only at launch, i18n-ready                                                                                                        | assumed               | Default                                                                                                                                                             | 20.2                                           |
| 2026-11-29 | Sign-in by magic link and Google                                                                                                          | assumed               | Default                                                                                                                                                             | 3.6                                            |
| 2026-11-29 | kg default, lb per user                                                                                                                   | assumed               | SG and PH use metric                                                                                                                                                | 5                                              |
| 2026-11-29 | Drop sets count toward volume but not PRs                                                                                                 | assumed               | Matches "warm-ups don't skew PRs or volume"                                                                                                                         | 11                                             |
| 2026-11-29 | Solo builder, no fixed MVP date                                                                                                           | assumed               | Interview                                                                                                                                                           | 23                                             |
| 2026-11-29 | Phone, tablet and desktop layouts for every screen and every role (coach and client)                                                      | approved              | User request                                                                                                                                                        | 1.1, 1.2, 3.1, 4.3, 4.4                        |
| 2026-11-29 | TypeScript 7, with oxlint instead of ESLint                                                                                               | approved              | User request; typescript-eslint has no TS 7 support; matches the user's other projects                                                                              | 3.4, 3.5                                       |
| 2026-11-29 | No stored time zone: dates are the client's device calendar dates; time logs in UTC                                                       | approved              | User decision; the coach reads the client's own dates, devices convert times                                                                                        | 5, 8                                           |
| 2026-12-02 | Schedule mode per assignment: rotation (default) or calendar                                                                              | superseded 2026-12-28 | User choice; coaches with fixed days and timed programs need dates                                                                                                  | 1.1, 2, 5, 8, 12, 13, 18, 25                   |
| 2026-12-02 | Program of blocks per client; every assignment copies the plan; strict or flexible days per week                                          | removed 2026-12-28    | User choice; coaches plan in phases, switch styles and tailor plans per client                                                                                      | 1.3, 5, 6, 8, 13, 17, 21                       |
| 2026-12-02 | Simple calendar-only planning: plans spread onto a client's calendar once; single sessions                                                | approved              | User choice: blocks were too complex; start simple, add complexity later                                                                                            | 6.1, 8.3, 8.4, 8.5, 8.6                        |
| 2026-12-09 | Several coaches per client; the client trains with one coach's plan (or solo) at a time                                                   | approved              | User choice: switch freely, nothing deleted, coaches aren't told                                                                                                    | 3, 5, 19                                       |
| 2026-12-10 | Standardize load logging by equipment (per dumbbell, total barbell, added bodyweight); 1x volume                                          | approved              | User choice: zero mental math mid-set, clear UI labels, no hidden volume multipliers                                                                                | 6, 9, 11                                       |
| 2026-12-18 | Drop templates: every plan is reusable, Duplicate replaces Save as template; Schedule replaces Rotation in the builder                    | approved              | User choice: adding a plan to a calendar already copies it, so templates added nothing                                                                              | 1.3, 6, 8.3                                    |
| 2026-12-23 | Native app (Expo) for coaches and clients, in steps: client screens, everyday coach screens, then plan building                           | approved              | User choice: native is needed whatever the iPhone check shows; replaces "native only if the iPhone spike fails"; see ADR 0004                                       | 1.5, 2.2, 3.1, 3.5, 3.7, 4.3, 17, 20.1, 21, 23 |
| 2026-12-25 | A client invite is one short code, typed on the web or in the app, and a link that holds the same code                                    | approved              | User choice: inviting must not depend on the platform; coaching apps commonly pair a link with a typed code                                                         | 1, 3.6, 14.1, 14.2                             |
| 2026-12-26 | A set starts from the plan's new target load, or the next load up after the top of the rep range on every set                             | approved              | User choice: a coach's new target was hidden behind last time's load, and progress needs a nudge; one tap goes back                                                 | 9.1                                            |
| 2026-12-26 | A client can move their own workout to another day of this week or next; the coach is notified and can change it                          | approved              | User choice: a missed day was a dead end in the app; exercises stay the coach's                                                                                     | 8.3                                            |
| 2026-12-26 | A coach can answer a client's note or pain flag, once per note; it shows on the client's Today. Not a chat                                | approved              | User choice: a note or pain flag got no answer in the app                                                                                                           | 15                                             |
| 2026-12-27 | The coach sees whose calendar runs out within a week, and can repeat its last 1, 2 or 4 weeks                                             | approved              | User choice: a plan ended without anyone noticing, and adding more weeks meant filling the calendar again                                                           | 8.3, 13.1                                      |
| 2026-12-27 | Coach plans with client limits (Free 3, superseded 2026-12-29; Pro 15, Plus 50), nothing charged; no payment tracking or checkout for now | approved              | User choice: plans without a way to pay, changed by hand for testing (the limits may still change); a connected client is one who has paid their coach              | 2.2, 4.4, 5, 14.3, 17                          |
| 2026-12-28 | Remove program blocks and rotation plans from the API; the database columns stay                                                          | approved              | User choice: no screen used them, and moving the backend to Prisma 8 is simpler without them                                                                        | 1.1, 1.3, 8, 13.1                              |
| 2026-12-29 | Coach-first: every new account is a client who needs a coach; only Pro and Plus coach, set by hand for now                                | approved              | User choice: FormFuel's strength is the coach and client link, not solo logging. Free no longer includes 3 clients; an AI coach may serve clients without one later | 1.2, 3.6, 14.3, 17, 19                         |
| 2026-12-29 | Clients without a coach open and explore the client app directly instead of being gated on Welcome                                        | approved              | User choice: newly signed-up clients should be able to explore the app before receiving a coach invite; empty states offer to enter an invite code                  | 1.2, 3.6                                       |
| 2026-12-31 | Client-side Workout & Progress Social Share Studio on web and mobile with 6 card themes, 5 platform formats, and privacy toggles          | approved              | User request: modern, fun, all-ages social sharing without exposing readiness, soreness, pain flags, or nutrition logs                                              | 9.1, 11.1, 20.3                                |
| 2026-12-31 | Native live workout view on iOS (Live Activities / Dynamic Island) and Android (ongoing custom notification) via `expo-widgets`           | approved              | User request: glanceable rest timer and set progress on the Lock Screen during live workouts, using official Expo SDK 58 `expo-widgets`                             | 9.1, 20.3                                      |
| 2026-12-31 | Collaborative modular Fuel Menu & workout-paired Today/Summary fuel (Twin-Ring, pre/post-workout cues, 1-tap Eat & Shuffle)               | approved              | User request: nutrition is 70–80% of results; elevate it beside workouts in an easy, playful, offline-first way without rigid recipes or paid APIs                  | 5, 8.1, 9.1, 12.4                              |

# 23. Delivery Phases and Dependency Guidance

## Phase 1: Foundation

Monorepo and web app scaffold, API scaffold, CI, iPhone PWA offline spike, database and ORM, auth
and access rules, i18n, design system and app shell, deploys, exercise seed data.

## Phase 2: Core training loop

Invites, plan builder, supersets and templates, assignment with rotation, client overview, live
mode with offline sync, rest timer and swap, summary with PRs and volume, coach client view.

## Phase 3: Nutrition

Targets, quick-add, favorites, copy yesterday.

## Phase 4: Should-haves

Notes, pain flags and readiness; optional video; weekly digest; solo mode.

## Phase 5: Native app

A trial on real phones comes first: offline logging, and the rest alert on a locked phone. Then
one app for both roles, in steps:

1. Client: Today, live workout, food, progress.
2. Everyday coach work: client list, client progress, inbox and notifications.
3. Plan builder and calendar editing, which stay on the web until then.

The web app keeps every feature.

Dependency guidance only. GitHub Issues owns the live backlog.

# 24. Testing Strategy

Unit tests (Vitest) for business rules in `packages/shared` (weekly progress, estimated duration, PRs,
volume, day type) and for API authorization and sync idempotency. Manual browser verification for
UI, including a narrow mobile viewport and airplane mode. E2E tests only when explicitly required.

# 25. Success Criteria

| Metric                                                               | Target                     | How measured                                                                      |
| -------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------- |
| Completed workouts per active client per week vs target (north star) | 80% of target in the pilot | Sessions completed / weekly target (calendar mode: the week's scheduled workouts) |
| Median time to log a set                                             | Under 2 s                  | Time between rest end and next set completion                                     |
| Clients still logging in week 2                                      | 70%                        | Clients with at least 1 session in week 2                                         |
| Food-logging days per week                                           | 5 of 7                     | Distinct local dates with an entry                                                |
