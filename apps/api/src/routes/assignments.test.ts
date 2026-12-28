import { uuidv7 } from "@formfuel/shared";
import { describe, expect, it } from "vitest";
import { useTestApp } from "../test-database";

const TODAY = "2026-11-26"; // a Thursday; the week is 2026-11-23 to 2026-11-29

const { calendar, exercise, link, models, person, signedOut } = useTestApp({
  now: () => new Date(`${TODAY}T02:00:00Z`),
});

const overviewPath = (clientId: string, date = TODAY) =>
  `/clients/${clientId}/assignment?date=${date}`;

async function setup() {
  const [coach, other, client] = [
    await person({ isCoach: true }),
    await person({ isCoach: true }),
    await person(),
  ];
  await link(coach, client, "active");
  const press = await exercise("Overhead Press");
  /** Puts a workout on a date, done that day when `done`. */
  const schedule = async (
    { assignmentId, dayId }: { assignmentId: string; dayId: string },
    localDate: string,
    done: boolean | "started" = false,
  ) => {
    const id = uuidv7();
    const day = { assignmentId, planDayId: dayId, localDate };
    await models.ScheduledWorkout.create({ id, dayTitle: "Day", ...day });
    if (done) {
      const at = new Date(`${localDate}T09:00:00Z`);
      await models.WorkoutSession.create({
        id: uuidv7(),
        clientId: client.id,
        scheduledWorkoutId: id,
        startedAt: at,
        completedAt: done === "started" ? null : at,
        updatedAt: at,
        ...day,
      });
    }
    return id;
  };
  return { coach, other, client, press, schedule };
}

describe("the client's calendar overview", () => {
  it("is for the client and their active coach only", async () => {
    const { coach, other, client } = await setup();
    const past = await person();
    await link(coach, past, "ended");
    await link(other, past, "invited");
    expect((await signedOut("GET", overviewPath(client.id))).status).toBe(401);
    expect((await client.call("GET", overviewPath(client.id))).status).toBe(200);
    expect((await coach.call("GET", overviewPath(client.id))).status).toBe(200);
    expect((await other.call("GET", overviewPath(client.id))).status).toBe(403);
    expect((await past.call("GET", overviewPath(client.id))).status).toBe(403);
    // Coaching ended, and an invite that isn't accepted yet.
    expect((await coach.call("GET", overviewPath(past.id))).status).toBe(403);
    expect((await other.call("GET", overviewPath(past.id))).status).toBe(403);
    // The date is required and must be a calendar date.
    expect((await client.call("GET", `/clients/${client.id}/assignment`)).status).toBe(422);
    expect((await client.call("GET", overviewPath(client.id, "2026-13-01"))).status).toBe(422);
  });

  it("returns Next up, its estimated duration and the week", async () => {
    const { coach, client, press, schedule } = await setup();
    const empty = await client.call("GET", overviewPath(client.id));
    expect(await empty.json()).toEqual({ assignment: null });

    const { assignmentId, plan } = await calendar(client.id, coach.id, ["A", "B", "C", "D"], press);
    const [a, b, c, d] = plan.days.map((day) => ({ assignmentId, dayId: day.id }));
    await schedule(a!, "2026-11-23", true);
    await schedule(b!, TODAY);
    // After next week: only the first of them shows, as what is next.
    await schedule(d!, "2026-12-11");
    const nextId = await schedule(c!, "2026-12-10");

    const res = await client.call("GET", overviewPath(client.id));
    const { assignment } = (await res.json()) as { assignment: Record<string, unknown> };
    expect(assignment).toMatchObject({
      planId: plan.id,
      scheduleMode: "calendar",
      nextUp: { dayId: b!.dayId, title: "B", muscleTags: ["quads"], estimatedMinutes: 5 },
      week: { weekStart: "2026-11-23", weekEnd: "2026-11-29", completed: 1, target: 2 },
      calendar: { entries: [{}, {}], next: { id: nextId } },
    });
    // Only the days of those show, with the same header as Next up.
    const days = assignment.days as { dayId: string }[];
    expect(days.map((day) => day.dayId)).toEqual([a!.dayId, b!.dayId, c!.dayId]);
    expect(days[1]).toEqual(assignment.nextUp);
  });
});

describe("ending coaching", () => {
  it("ends the calendar, keeping what the client did, started or missed", async () => {
    const { coach, other, client, press, schedule } = await setup();
    const { assignmentId, plan } = await calendar(client.id, coach.id, ["A"], press);
    const day = { assignmentId, dayId: plan.days[0]!.id };
    const kept = [
      await schedule(day, "2026-11-20"),
      await schedule(day, "2026-11-24", true),
      await schedule(day, "2026-12-20", "started"),
    ];
    await schedule(day, "2026-12-01");
    // The client's calendar from another coach is not this one's to end.
    const elsewhere = await calendar(client.id, other.id, ["B"], press);
    await schedule({ ...elsewhere, dayId: elsewhere.plan.days[0]!.id }, "2026-12-01");

    expect((await coach.call("DELETE", `/coach/clients/${client.id}`)).status).toBe(204);
    const after = await client.call("GET", overviewPath(client.id));
    expect(await after.json()).toEqual({ assignment: null });
    const rows = (id: string) =>
      models.ScheduledWorkout.select("id")
        .where({ assignmentId: id })
        .orderBy((row) => row.localDate.asc())
        .all();
    expect((await rows(assignmentId)).map((row) => row.id)).toEqual(kept);
    expect(await rows(elsewhere.assignmentId)).toHaveLength(1);
    // It has no client date, so it ends on the latest date anywhere on Earth. No weekly target
    // from then on, which streaks and old digests read.
    const lastDay = "2026-11-27";
    expect(await models.Assignment.first({ id: assignmentId })).toMatchObject({ endedOn: lastDay });
    const targets = await models.WeeklyTargetChange.select(
      "coachId",
      "weeklyTarget",
      "effectiveFrom",
    )
      .where({ clientId: client.id })
      .all();
    expect(targets).toEqual([{ coachId: coach.id, weeklyTarget: null, effectiveFrom: lastDay }]);
    const sessions = await models.WorkoutSession.select("assignmentId")
      .where({ clientId: client.id })
      .all();
    expect(sessions).toEqual([{ assignmentId }, { assignmentId }]);
    expect(await models.Assignment.first({ id: elsewhere.assignmentId })).toMatchObject({
      endedAt: null,
    });
  });
});
