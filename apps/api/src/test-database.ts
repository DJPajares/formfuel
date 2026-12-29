// Test helpers: the real app on a real database.
import { createOrm } from "@formfuel/db/orm";
import { uuidv7 } from "@formfuel/shared";
import { afterAll, beforeAll } from "vitest";
import { createApp } from "./create-app";
import { createServices } from "./services";
import { type DayInput, insertDays } from "./services/plan-days";
import { TEST_DATABASE_URL } from "./test-database-url";
import { testKeys } from "./test-support";

type Call = (method: string, path: string, body?: unknown) => Promise<Response>;

/**
 * The app on the test database, for one test file. Files run at the same time on the same database
 * and nothing is cleaned up, so each test makes its own people with `person()` and never counts
 * rows it didn't add. `now` is the app's clock.
 */
export function useTestApp({ now }: { now?: () => Date } = {}) {
  const orm = createOrm(TEST_DATABASE_URL);
  const services = createServices(() => orm);
  let keys: Awaited<ReturnType<typeof testKeys>>;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    keys = await testKeys();
    app = createApp({
      webOrigins: [],
      verifyToken: keys.verifyToken,
      services,
      ...(now && { now }),
    });
  });
  afterAll(async () => {
    await orm.close();
  });

  const people = new Map<string, Call>();
  /** Calls the API signed out. */
  const signedOut: Call = async (method, path, body) =>
    app.request(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });

  return {
    models: orm.orm.formfuel,
    services,
    /** Calls the API as is, such as with a token from `sign`. */
    request: async (path: string, init?: RequestInit) => app.request(path, init),
    /** An access token shaped like Supabase's. Override claims to make a bad one. */
    sign: (...claims: Parameters<typeof keys.sign>) => keys.sign(...claims),
    signedOut,
    /** Calls the API as the person with this id, or signed out without one. */
    callAs: (method: string, path: string, as?: string, body?: unknown) =>
      (as ? people.get(as)! : signedOut)(method, path, body),
    /** A new user, and a function that calls the API as them. */
    async person(user: { displayName?: string; isCoach?: boolean } = {}) {
      const id = uuidv7();
      await orm.orm.formfuel.User.create({
        id,
        displayName: "Test",
        ...(user.isCoach && { coachPlan: "pro" as const }),
        ...user,
      });
      const token = await keys.sign(id);
      const call: Call = async (method, path, body) =>
        app.request(path, {
          method,
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
      people.set(id, call);
      return { id, call };
    },
    /** Makes `coach` the client's coach, or one who is only invited or no longer theirs. */
    link: (coach: { id: string }, client: { id: string }, status: "active" | "invited" | "ended") =>
      orm.orm.formfuel.CoachClient.create({ coachId: coach.id, clientId: client.id, status }),
    /** Adds an exercise: in the library, or a coach's own. */
    async exercise(name: string, ownerCoachId: string | null = null) {
      const { id } = await orm.orm.formfuel.Exercise.select("id").create({
        name,
        equipment: "machine",
        primaryMuscles: ["quads"],
        secondaryMuscles: [],
        defaultCues: ["Brace"],
        ownerCoachId,
      });
      return id;
    },
    /**
     * Starts the client's calendar from this coach with a workout for each title, on no dates.
     * Each has one set of the exercise, unless `day` says what is in it.
     */
    async calendar(
      clientId: string,
      coachId: string,
      titles: string[],
      exerciseId: string,
      day: Partial<Omit<DayInput, "title">> = {},
    ) {
      const { Assignment, Plan } = orm.orm.formfuel;
      const plan = await Plan.select("id").create({
        ownerId: coachId,
        forClientId: clientId,
        title: "Training",
      });
      const days = titles.map((title, position) => ({ id: uuidv7(), position, title }));
      const set = { setType: "working" as const, repMin: 5, repMax: 5, targetRir: 2 };
      const exercises = [
        { exerciseId, restSeconds: 90, cues: [], sets: [{ ...set, targetLoadKg: 50 }] },
      ];
      await insertDays(
        orm.orm.formfuel,
        plan.id,
        days.map((row) => ({ description: null, exercises, ...day, ...row })),
      );
      const { id } = await Assignment.select("id").create({
        planId: plan.id,
        clientId,
        coachId,
        scheduleMode: "calendar",
        ...(now && { startedAt: now() }),
      });
      return { assignmentId: id, plan: { id: plan.id, days } };
    },
  };
}
