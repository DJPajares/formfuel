import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { type AvailabilityAnswer, createGymSets, mergeGymSets } from "./gym-sets";
import { createOutbox, type OutboxRecord } from "./outbox";
import { memoryDb } from "./test-db";

const answer = (updatedAt: string | null, gymIds: string[] = []): AvailabilityAnswer => ({
  gyms: [
    { id: "home", name: "Home" },
    { id: "city", name: "City" },
  ],
  exercises: [
    { exerciseId: "squat", name: "Squat", primaryMuscles: [], gymIds, notGymIds: [], updatedAt },
  ],
});

function phone() {
  const db = memoryDb(new DatabaseSync(":memory:"));
  const outbox = createOutbox(db);
  return { outbox, gymSets: createGymSets(db, outbox) };
}

describe("gyms per exercise on the phone", () => {
  it("shows a change until the server has a newer one, without gyms removed since", () => {
    const { gymSets } = phone();
    gymSets.save("me", "squat", { gymIds: ["home", "gone"], notGymIds: ["city"] }, null);
    const changes = gymSets.changes("me");
    expect(mergeGymSets(answer(null), changes).get("squat")).toMatchObject({
      gymIds: ["home"],
      notGymIds: ["city"],
    });
    const newer = answer("2999-01-01T00:00:00.000Z", ["city"]);
    expect(mergeGymSets(newer, changes).get("squat")).toMatchObject({ gymIds: ["city"] });
  });

  it("sends one record per exercise, and keeps two people on a phone apart", async () => {
    const { outbox, gymSets } = phone();
    gymSets.save("me", "squat", { gymIds: ["home"], notGymIds: [] }, null);
    gymSets.save("you", "squat", { gymIds: ["city"], notGymIds: [] }, null);
    // A clock that is behind still makes a later change.
    gymSets.save("me", "squat", { gymIds: [], notGymIds: ["home"] }, "2999-01-01T00:00:00.000Z");
    const sent: OutboxRecord[] = [];
    await outbox.flush("me", async (records) => {
      sent.push(...records);
      return records.map(({ id }) => ({ id, status: "applied" }));
    });
    expect(sent).toEqual([
      {
        kind: "exerciseAvailability",
        id: "squat",
        gymIds: [],
        notGymIds: ["home"],
        updatedAt: "2999-01-01T00:00:00.001Z",
      },
    ]);
    expect(outbox.pendingCount("me")).toBe(0);
    expect(gymSets.changes("you")).toMatchObject([{ gymIds: ["city"] }]);
  });
});
