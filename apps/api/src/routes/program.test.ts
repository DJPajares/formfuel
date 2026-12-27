import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../create-app";
import {
  CLIENT_1,
  CLIENT_2,
  COACH_A,
  COACH_B,
  type MemoryExercise,
  memoryStore,
  testKeys,
  noServices,
} from "../test-support";

// Programs of blocks (PRD §8.5): a coach queues copies of their plans for a client; each block has
// a length, a schedule mode and a fit check against the client's training days.

const EX_PRESS = "0193a8f0-0000-7000-8000-000000000101";
const EXERCISES: MemoryExercise[] = [
  {
    id: EX_PRESS,
    name: "Overhead Press",
    primaryMuscles: ["frontDelts"],
    secondaryMuscles: [],
    equipment: "barbell",
    imagePath: null,
    videoUrl: null,
    animationClip: null,
    defaultCues: [],
    ownerCoachId: null,
  },
];

// A Wednesday: the week is Monday 2026-11-30 to Sunday 2026-12-06.
const TODAY = "2026-12-02";
const blocksPath = (clientId = CLIENT_1) => `/clients/${clientId}/program/blocks`;

interface Block {
  id: string;
  planId: string;
  planTitle: string;
  status: "ended" | "current" | "queued";
  scheduleMode: string;
  start: string | null;
  end: string | null;
  estimated: boolean;
  lengthWeeks: number | null;
  lengthSessions: number | null;
  weekdays: number[];
  completedSessions: number;
}

async function setup() {
  const keys = await testKeys();
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active" },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended" },
    ],
    EXERCISES,
  );
  for (const [id, isCoach] of [
    [COACH_A, true],
    [COACH_B, true],
    [CLIENT_1, false],
    [CLIENT_2, false],
  ] as const) {
    mem.users.set(id, { id, displayName: id, unitPreference: "kg", isCoach });
  }
  let clock = new Date(`${TODAY}T02:00:00Z`);
  const app = createApp({
    services: noServices,
    webOrigins: [],
    auth: { verifyToken: keys.verifyToken, store: mem.store },
    now: () => clock,
  });
  const call = async (method: string, path: string, as?: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        ...(as ? { Authorization: `Bearer ${await keys.sign(as)}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  /** A 2-day plan of Coach A's with block settings. */
  async function createPlan(
    title: string,
    settings: {
      frequency?: "strict" | "flexible";
      weeklyTarget?: number;
      weeklyTargetMax?: number;
    } = {},
  ) {
    const created = await call("POST", "/plans", COACH_A, { title });
    const { id } = (await created.json()) as { id: string };
    const days = ["Day A", "Day B"].map((dayTitle) => ({
      title: dayTitle,
      description: null,
      exercises: [
        {
          exerciseId: EX_PRESS,
          restSeconds: 90,
          cues: [],
          sets: [{ setType: "working", repMin: 5, repMax: 5, targetLoadKg: 50, targetRir: 2 }],
        },
      ],
    }));
    const saved = await call("PUT", `/plans/${id}`, COACH_A, {
      title,
      description: null,
      weeklyTarget: settings.weeklyTarget ?? 3,
      frequency: settings.frequency ?? "strict",
      weeklyTargetMax: settings.weeklyTargetMax ?? null,
      days,
    });
    expect(saved.status).toBe(200);
    return (await saved.json()) as { id: string };
  }

  const addBlock = (planId: string, extra: object = {}, as = COACH_A, clientId = CLIENT_1) =>
    call("POST", blocksPath(clientId), as, {
      planId,
      start: "after",
      lengthWeeks: 2,
      lengthSessions: null,
      scheduleMode: "rotation",
      weekdays: [],
      localDate: TODAY,
      ...extra,
    });
  const program = async (date = TODAY, as = CLIENT_1) => {
    const res = await call("GET", `/clients/${CLIENT_1}/program?date=${date}`, as);
    expect(res.status).toBe(200);
    return (await res.json()) as { trainingDaysPerWeek: number | null; blocks: Block[] };
  };

  return {
    mem,
    call,
    createPlan,
    addBlock,
    program,
    blocksPath,
    setClock: (iso: string) => (clock = new Date(iso)),
  };
}

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});

describe("program access (PRD §3.6)", () => {
  it("lets only the client and their active coach read it", async () => {
    const path = `/clients/${CLIENT_1}/program?date=${TODAY}`;
    expect((await s.call("GET", path)).status).toBe(401);
    expect((await s.call("GET", path, CLIENT_1)).status).toBe(200);
    expect((await s.call("GET", path, COACH_A)).status).toBe(200);
    expect((await s.call("GET", path, COACH_B)).status).toBe(403);
    expect((await s.call("GET", path, CLIENT_2)).status).toBe(403);
    // An ended coach is refused.
    expect(
      (await s.call("GET", `/clients/${CLIENT_2}/program?date=${TODAY}`, COACH_A)).status,
    ).toBe(403);
    expect((await s.call("GET", `/clients/${CLIENT_1}/program`, CLIENT_1)).status).toBe(422);
  });

  it("lets only the active coach change it: not the client, another coach or an ended coach", async () => {
    const plan = await s.createPlan("Strength");
    expect((await s.addBlock(plan.id, {}, CLIENT_1)).status).toBe(403);
    expect((await s.addBlock(plan.id, {}, COACH_B)).status).toBe(403);
    expect((await s.addBlock(plan.id, {}, COACH_A, CLIENT_2)).status).toBe(403);
    // Another coach's plan is not found.
    const other = await s.call("POST", "/plans", COACH_B, { title: "B's plan" });
    const { id: otherId } = (await other.json()) as { id: string };
    expect((await s.addBlock(otherId)).status).toBe(404);

    const added = await s.addBlock(plan.id);
    expect(added.status).toBe(201);
    const queued = (await (await s.addBlock(plan.id)).json()) as { blockId: string };
    const blockPath = `${s.blocksPath()}/${queued.blockId}`;
    for (const as of [CLIENT_1, COACH_B]) {
      expect(
        (
          await s.call("PATCH", blockPath, as, {
            lengthWeeks: 3,
            lengthSessions: null,
            localDate: TODAY,
          })
        ).status,
      ).toBe(403);
      expect((await s.call("DELETE", blockPath, as)).status).toBe(403);
    }
    expect((await s.program()).blocks).toHaveLength(2);
  });

  it("keeps each of a client's coaches to their own blocks", async () => {
    const plan = await s.createPlan("Strength");
    const queued = (await (await s.addBlock(plan.id)).json()) as { blockId: string };
    s.mem.links.push({
      coachId: COACH_B,
      clientId: CLIENT_1,
      status: "active",
      createdAt: new Date(),
    });
    const blockPath = `${s.blocksPath()}/${queued.blockId}`;
    const update = { lengthWeeks: 3, lengthSessions: null, localDate: TODAY };
    expect((await s.call("PATCH", blockPath, COACH_B, update)).status).toBe(404);
    expect((await s.call("DELETE", blockPath, COACH_B)).status).toBe(404);
    expect((await s.mem.store.listProgram(CLIENT_1, COACH_A)).length).toBe(1);
    expect(await s.mem.store.listProgram(CLIENT_1, COACH_B)).toEqual([]);
  });

  it("lets the client or their coach set the training days, nobody else", async () => {
    const path = `/clients/${CLIENT_1}/training-days`;
    expect((await s.call("PUT", path, CLIENT_1, { trainingDaysPerWeek: 4 })).status).toBe(200);
    expect((await s.call("PUT", path, COACH_A, { trainingDaysPerWeek: 3 })).status).toBe(200);
    expect((await s.call("PUT", path, COACH_B, { trainingDaysPerWeek: 5 })).status).toBe(403);
    expect((await s.call("PUT", path, CLIENT_2, { trainingDaysPerWeek: 5 })).status).toBe(403);
    expect((await s.call("PUT", path, CLIENT_1, { trainingDaysPerWeek: 9 })).status).toBe(422);
    expect((await s.program()).trainingDaysPerWeek).toBe(3);
  });
});

describe("program of blocks (PRD §8.5, §8.6)", () => {
  it("starts the first block today and dates queued blocks after it, each a copy", async () => {
    const strength = await s.createPlan("Strength");
    const hypertrophy = await s.createPlan("Hypertrophy", { weeklyTarget: 4 });
    const first = await s.addBlock(strength.id);
    expect(await first.json()).toMatchObject({ status: "current" });
    const second = await s.addBlock(hypertrophy.id, { lengthWeeks: null, lengthSessions: 12 });
    expect(await second.json()).toMatchObject({ status: "queued" });

    const { blocks } = await s.program();
    expect(blocks.map((b) => [b.planTitle, b.status, b.start, b.end, b.estimated])).toEqual([
      ["Strength", "current", "2026-12-02", "2026-12-13", false],
      // 12 sessions at 4 a week: 3 weeks, estimated.
      ["Hypertrophy", "queued", "2026-12-14", "2027-01-03", true],
    ]);
    // Each block is the client's own copy, hidden from the coach's library.
    expect(blocks.map((b) => b.planId)).not.toContain(strength.id);
    const library = (await (await s.call("GET", "/plans", COACH_A)).json()) as {
      plans: { id: string; assignees: { id: string }[] }[];
    };
    expect(library.plans.map((p) => p.id).toSorted()).toEqual(
      [strength.id, hypertrophy.id].toSorted(),
    );
    expect(library.plans.find((p) => p.id === strength.id)?.assignees).toEqual([
      expect.objectContaining({ id: CLIENT_1 }),
    ]);

    // The client's Today shows the current block and what's coming up.
    const overview = await s.call("GET", `/clients/${CLIENT_1}/assignment?date=${TODAY}`, CLIENT_1);
    const { assignment } = (await overview.json()) as {
      assignment: { planTitle: string; block: Record<string, unknown> };
    };
    expect(assignment.planTitle).toBe("Strength");
    expect(assignment.block).toMatchObject({
      startsOn: "2026-12-02",
      lengthWeeks: 2,
      weekNumber: 1,
      end: "2026-12-13",
      next: { title: "Hypertrophy" },
    });
  });

  it("refuses a block that needs more days than the client can train", async () => {
    await s.call("PUT", `/clients/${CLIENT_1}/training-days`, COACH_A, { trainingDaysPerWeek: 4 });
    const strict5 = await s.createPlan("Five", { weeklyTarget: 5 });
    const flexible = await s.createPlan("Flex", {
      frequency: "flexible",
      weeklyTarget: 3,
      weeklyTargetMax: 5,
    });
    const refused = await s.addBlock(strict5.id);
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ error: { code: "block_unfit" } });
    expect((await s.addBlock(flexible.id)).status).toBe(201);
  });

  it("needs exactly one length", async () => {
    const plan = await s.createPlan("Strength");
    expect((await s.addBlock(plan.id, { lengthWeeks: null })).status).toBe(422);
    expect((await s.addBlock(plan.id, { lengthSessions: 12 })).status).toBe(422);
    expect((await s.addBlock(plan.id, { lengthWeeks: 27 })).status).toBe(422);
  });

  it("starts the next block next Monday by ending the current one this Sunday", async () => {
    const strength = await s.createPlan("Strength");
    const deload = await s.createPlan("Deload");
    await s.addBlock(strength.id, { lengthWeeks: 6 });
    await s.addBlock(deload.id, { start: "nextMonday", lengthWeeks: 1 });
    const { blocks } = await s.program();
    expect(blocks.map((b) => [b.planTitle, b.start, b.end, b.lengthWeeks])).toEqual([
      ["Strength", "2026-12-02", "2026-12-06", 1],
      ["Deload", "2026-12-07", "2026-12-13", 1],
    ]);
  });

  it("hands over to the next block once the current one is over, filling a calendar block", async () => {
    const strength = await s.createPlan("Strength");
    const hypertrophy = await s.createPlan("Hypertrophy");
    await s.addBlock(strength.id, { lengthWeeks: 2 });
    await s.addBlock(hypertrophy.id, {
      lengthWeeks: 1,
      scheduleMode: "calendar",
      weekdays: [1, 3, 5],
    });

    // Nobody opened the app until Wednesday: the block still starts the day after the last one.
    const { blocks } = await s.program("2026-12-16");
    expect(blocks.map((b) => [b.planTitle, b.status, b.start, b.end])).toEqual([
      ["Strength", "ended", "2026-12-02", "2026-12-13"],
      ["Hypertrophy", "current", "2026-12-14", "2026-12-20"],
    ]);
    const res = await s.call(
      "GET",
      `/clients/${CLIENT_1}/schedule?from=2026-12-14&to=2026-12-20`,
      CLIENT_1,
    );
    const schedule = (await res.json()) as {
      scheduleMode: string;
      entries: { title: string; localDate: string }[];
    };
    expect(schedule.scheduleMode).toBe("calendar");
    expect(schedule.entries.map((e) => `${e.localDate} ${e.title}`)).toEqual([
      "2026-12-14 Day A",
      "2026-12-16 Day B",
      "2026-12-18 Day A",
    ]);
  });

  it("extends the current block and removes only queued blocks", async () => {
    const strength = await s.createPlan("Strength");
    const deload = await s.createPlan("Deload");
    const current = (await (await s.addBlock(strength.id)).json()) as { blockId: string };
    const queued = (await (await s.addBlock(deload.id)).json()) as { blockId: string };

    const extend = { lengthWeeks: 4, lengthSessions: null, localDate: TODAY };
    expect(
      (await s.call("PATCH", `${s.blocksPath()}/${current.blockId}`, COACH_A, extend)).status,
    ).toBe(204);
    expect((await s.program()).blocks[0]?.end).toBe("2026-12-27");

    expect((await s.call("DELETE", `${s.blocksPath()}/${current.blockId}`, COACH_A)).status).toBe(
      404,
    );
    expect((await s.call("DELETE", `${s.blocksPath()}/${queued.blockId}`, COACH_A)).status).toBe(
      204,
    );
    expect((await s.program()).blocks.map((b) => b.planTitle)).toEqual(["Strength"]);
  });

  it("fills or clears a current calendar block's dates when its length changes", async () => {
    const plan = await s.createPlan("Strength");
    const { blockId } = (await (
      await s.addBlock(plan.id, { lengthWeeks: 1, scheduleMode: "calendar", weekdays: [1, 3, 5] })
    ).json()) as { blockId: string };
    const dates = async () => {
      const res = await s.call(
        "GET",
        `/clients/${CLIENT_1}/schedule?from=${TODAY}&to=2026-12-31`,
        CLIENT_1,
      );
      const body = (await res.json()) as { entries: { localDate: string }[] };
      return body.entries.map((e) => e.localDate);
    };
    expect(await dates()).toEqual(["2026-12-02", "2026-12-04"]);
    const path = `${blocksPath()}/${blockId}`;
    const length = (lengthWeeks: number) =>
      s.call("PATCH", path, COACH_A, { lengthWeeks, lengthSessions: null, localDate: TODAY });
    expect((await length(2)).status).toBe(204);
    expect(await dates()).toEqual([
      "2026-12-02",
      "2026-12-04",
      "2026-12-07",
      "2026-12-09",
      "2026-12-11",
    ]);
    expect((await length(1)).status).toBe(204);
    expect(await dates()).toEqual(["2026-12-02", "2026-12-04"]);
  });

  it("starts a new block today when the current one is already over", async () => {
    const strength = await s.createPlan("Strength");
    const next = await s.createPlan("Hypertrophy");
    await s.addBlock(strength.id, { lengthWeeks: 1 });
    // Three weeks later the 1-week block has run past its end with nothing queued.
    const later = await s.addBlock(next.id, { localDate: "2026-12-23" });
    expect(await later.json()).toMatchObject({ status: "current" });
    const { blocks } = await s.program("2026-12-23");
    expect(blocks.map((b) => [b.planTitle, b.status, b.start, b.end])).toEqual([
      ["Strength", "ended", "2026-12-02", "2026-12-22"],
      ["Hypertrophy", "current", "2026-12-23", "2027-01-03"],
    ]);
  });

  it("ends the current block and drops queued ones when coaching ends", async () => {
    const strength = await s.createPlan("Strength");
    const next = await s.createPlan("Hypertrophy");
    await s.addBlock(strength.id);
    await s.addBlock(next.id);
    expect((await s.call("DELETE", `/coach/clients/${CLIENT_1}`, COACH_A)).status).toBe(204);
    const blocks = await s.mem.store.listProgram(CLIENT_1, COACH_A);
    // The server has no device date: the block's last day is tomorrow in UTC, so no time zone
    // loses a session logged today.
    expect(blocks.map((b) => [b.planTitle, b.status, b.endedOn])).toEqual([
      ["Strength", "ended", "2026-12-03"],
    ]);
    // The queued block's plan copy goes with it.
    expect([...s.mem.plans.values()].filter((p) => p.forClientId === CLIENT_1)).toHaveLength(1);
  });

  it("never shortens the current block to end before today", async () => {
    const plan = await s.createPlan("Strength");
    const { blockId } = (await (await s.addBlock(plan.id, { lengthWeeks: 4 })).json()) as {
      blockId: string;
    };
    // Two weeks on, a 1-week length would have ended last Sunday.
    const res = await s.call("PATCH", `${blocksPath()}/${blockId}`, COACH_A, {
      lengthWeeks: 1,
      lengthSessions: null,
      localDate: "2026-12-16",
    });
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ error: { code: "block_too_short" } });
  });

  it("keeps the block's end when the coach switches plans mid-block", async () => {
    const strength = await s.createPlan("Strength");
    const other = await s.createPlan("Other");
    const next = await s.createPlan("Hypertrophy");
    await s.addBlock(strength.id, { lengthWeeks: 3 });
    await s.addBlock(next.id);
    s.setClock("2026-12-09T02:00:00Z");
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: other.id,
      localDate: "2026-12-09",
    });
    const { blocks } = await s.program("2026-12-09");
    expect(blocks.map((b) => [b.planTitle, b.status, b.start, b.end])).toEqual([
      ["Strength", "ended", "2026-12-02", "2026-12-08"],
      ["Other", "current", "2026-12-09", "2026-12-20"],
      ["Hypertrophy", "queued", "2026-12-21", "2027-01-03"],
    ]);
  });

  it("starts a block queued behind one with no length next Monday", async () => {
    const strength = await s.createPlan("Strength");
    const next = await s.createPlan("Hypertrophy");
    // The old assign flow makes a current block with no length.
    await s.call("PUT", `/clients/${CLIENT_1}/assignment`, COACH_A, {
      planId: strength.id,
      localDate: TODAY,
    });
    await s.addBlock(next.id, { start: "after" });
    const { blocks } = await s.program();
    expect(blocks.map((b) => [b.planTitle, b.start, b.end])).toEqual([
      ["Strength", "2026-12-02", "2026-12-06"],
      ["Hypertrophy", "2026-12-07", "2026-12-20"],
    ]);
  });

  it("fills a calendar block on the plan's suggested days when none are picked", async () => {
    const plan = await s.createPlan("Strength");
    await s.addBlock(plan.id, { scheduleMode: "calendar", weekdays: [] });
    const res = await s.call(
      "GET",
      `/clients/${CLIENT_1}/schedule?from=${TODAY}&to=2026-12-06`,
      CLIENT_1,
    );
    const { entries } = (await res.json()) as { entries: { localDate: string }[] };
    // 3 days a week suggests Tue, Thu, Sat: from Wednesday that is Thursday and Saturday.
    expect(entries.map((e) => e.localDate)).toEqual(["2026-12-03", "2026-12-05"]);
  });

  it("warns in rotation when the week falls behind its target", async () => {
    const plan = await s.createPlan("Four", { weeklyTarget: 4 });
    await s.addBlock(plan.id);
    // Saturday with nothing done: 4 sessions left and 2 days to do them in.
    const res = await s.call("GET", `/clients/${CLIENT_1}/assignment?date=2026-12-05`, CLIENT_1);
    const { assignment } = (await res.json()) as { assignment: { pace: unknown } };
    expect(assignment.pace).toEqual({ left: 4, daysLeft: 2, behind: true });
  });
});
