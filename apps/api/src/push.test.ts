import { describe, expect, it, vi } from "vitest";
import { expoPush, type PushMessage, type PushSender, pushLines, sendAlerts } from "./push";
import type { InboxEventRecord } from "./store";
import { CLIENT_1, CLIENT_2, COACH_A, memoryStore } from "./test-support";

const at = (time: string) => new Date(`2026-12-06T${time}:00.000Z`);
const event = (
  kind: InboxEventRecord["kind"],
  time: string,
  personName = "Cam",
): InboxEventRecord => ({
  id: `${kind}:${time}`,
  kind,
  view: kind === "workoutsScheduled" ? "client" : "coach",
  at: at(time),
  personId: personName,
  personName,
  title: "Push day",
  count: 1,
});

describe("pushLines", () => {
  it("never tells a pain flag from a note, nor names the workout", () => {
    const lines = pushLines(
      [event("painFlag", "09:03"), event("note", "09:02"), event("workoutFinished", "09:01")],
      at("09:00"),
    );
    expect(lines).toEqual([
      { title: "Cam", body: "Left 2 notes for you" },
      { title: "Cam", body: "Finished a workout" },
    ]);
    expect(pushLines([event("painFlag", "09:03")], at("09:00"))).toEqual(
      pushLines([event("note", "09:03")], at("09:00")),
    );
  });

  it("skips what was told before, and more workouts added soon after the first", () => {
    expect(pushLines([event("note", "09:00")], at("09:00"))).toEqual([]);
    const added = [event("workoutsScheduled", "09:20"), event("workoutsScheduled", "09:00")];
    expect(pushLines(added, at("09:00"))).toEqual([]);
    expect(pushLines([event("workoutsScheduled", "09:31"), ...added], at("08:00"))).toEqual([
      { title: "Cam", body: "Added workouts to your calendar" },
    ]);
  });

  it("makes one line of a lot at once", () => {
    const names = ["Ana", "Ben", "Cam", "Dee"];
    expect(
      pushLines(
        names.map((name) => event("note", "09:01", name)),
        at("09:00"),
      ),
    ).toEqual([{ title: "New in FormFuel", body: "4 updates to look at" }]);
  });
});

async function setup() {
  const mem = memoryStore(
    [
      { coachId: COACH_A, clientId: CLIENT_1, status: "active", createdAt: at("00:00") },
      { coachId: COACH_A, clientId: CLIENT_2, status: "ended", createdAt: at("00:00") },
    ],
    [],
    [
      {
        id: "s-1",
        clientId: CLIENT_1,
        localDate: "2026-12-06",
        completedAt: at("09:00").toISOString(),
      },
      {
        id: "s-2",
        clientId: CLIENT_2,
        localDate: "2026-12-06",
        completedAt: at("09:00").toISOString(),
      },
    ],
  );
  await mem.store.ensureUser(COACH_A, { displayName: "Ana" });
  await mem.store.ensureUser(CLIENT_1, { displayName: "Cam" });
  await mem.store.ensureUser(CLIENT_2, { displayName: "Dee" });
  const send = vi.fn<PushSender>(async () => []);
  const run = () => sendAlerts(mem.store, send, [COACH_A], at("09:05"));
  return { store: mem.store, send, run };
}

describe("sendAlerts", () => {
  it("tells each phone once, only about active clients", async () => {
    const { store, send, run } = await setup();
    await store.savePushDevice(COACH_A, "t-1", at("08:00"));
    await store.savePushDevice(COACH_A, "t-2", at("08:00"));
    await store.savePushDevice(CLIENT_1, "t-3", at("08:00"));
    await Promise.all([run(), run()]);
    await run();
    const sent = send.mock.calls.flatMap(([messages]) => messages);
    expect(sent.map((m) => m.to).toSorted()).toEqual(["t-1", "t-2"]);
    expect(sent[0]).toMatchObject({ title: "Cam", body: "Finished a workout" });
    // No ids: the message passes through other companies.
    expect(JSON.stringify(sent)).not.toContain(CLIENT_1);
  });

  it("leaves out what came before alerts were on, or was already read", async () => {
    const { store, send, run } = await setup();
    await store.savePushDevice(COACH_A, "t-1", at("09:01"));
    await run();
    await store.removePushDevice(COACH_A, "t-1");
    await store.savePushDevice(COACH_A, "t-1", at("08:00"));
    await store.markInboxSeen(COACH_A, at("09:02"));
    await run();
    expect(send).not.toHaveBeenCalled();
  });

  it("forgets phones that are gone", async () => {
    const { store, send, run } = await setup();
    await store.savePushDevice(COACH_A, "t-1", at("08:00"));
    send.mockResolvedValue(["t-1"]);
    await run();
    expect(await store.listPushDevices(COACH_A)).toEqual([]);
  });

  it("keeps a phone that someone turned alerts on for while it was sending", async () => {
    const { store, send, run } = await setup();
    await store.savePushDevice(COACH_A, "t-1", at("08:00"));
    send.mockImplementation(async () => {
      await store.savePushDevice(CLIENT_1, "t-1", at("09:06"));
      return ["t-1"];
    });
    await run();
    expect(await store.listPushDevices(CLIENT_1)).toHaveLength(1);
  });
});

const message = (to: string) => ({ to }) as PushMessage;
const wait = async () => undefined;

describe("expoPush", () => {
  it("retries an outage and reports phones that are gone", async () => {
    const answers = [
      new Response(null, { status: 503 }),
      Response.json({
        data: [
          { status: "ok", id: "r-1" },
          { status: "error", details: { error: "DeviceNotRegistered" } },
        ],
      }),
      Response.json({
        data: { "r-1": { status: "error", details: { error: "DeviceNotRegistered" } } },
      }),
    ];
    const ask = vi.fn<typeof fetch>(async () => answers.shift()!);
    expect(await expoPush({ fetch: ask, wait })([message("a"), message("b")])).toEqual(["b", "a"]);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("logs only the error code", async () => {
    const log = vi.spyOn(console, "error").mockReturnValue(undefined);
    const answer = { data: [{ status: "error", details: { error: "InvalidCredentials" } }] };
    const ask = vi.fn<typeof fetch>(async () => Response.json(answer));
    expect(await expoPush({ fetch: ask, wait })([message("secret-token")])).toEqual([]);
    expect(log.mock.calls).toEqual([['{"push":"refused","error":"InvalidCredentials"}']]);
    log.mockRestore();
  });
});
