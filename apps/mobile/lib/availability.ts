import { type GymRecord, type GymSets, statusAt } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useMemo } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import { gymSets } from "./db";
import { type AvailabilityAnswer, mergeGymSets } from "./gym-sets";
import { save, useStored } from "./stored";
import { currentSession } from "./supabase";
import { type Answer, useAnswer } from "./use-answer";

// Where the client can do each exercise (PRD §7): they name their gyms once, online, then mark
// which ones have an exercise, also offline.

export type Availability = {
  /** The person's gyms, oldest first. */
  gyms: GymRecord[];
  /** Every exercise in their plans and history. */
  exercises: AvailabilityAnswer["exercises"];
  /** The gyms that have an exercise, undefined when nothing is known of it. */
  of: (exerciseId: string) => (GymSets & { updatedAt: string | null }) | undefined;
};

const load = (clientId: string) => async (session: Session) => {
  const res = await api.clients[":clientId"]["exercise-availability"].$get(
    { param: { clientId } },
    as(session),
  );
  if (!res.ok) throw new Error("availability_failed");
  const answer: AvailabilityAnswer = await res.json();
  return answer;
};

const loadMine = (session: Session) => load(session.user.id)(session);

/** The signed-in client's own gyms. Undefined until they have loaded once on this phone. */
export function useAvailability(): Availability | undefined {
  return useAvailabilityAnswer().data;
}

export function useAvailabilityAnswer(): Answer<Availability> {
  const { account } = useAccount();
  const { data, ...answer } = useAnswer("availability", account.id, loadMine);
  const changes = useStored(`gymSets:${account.id}`, () => gymSets.changes(account.id));
  const merged = useMemo(() => {
    if (!data) return undefined;
    const sets = mergeGymSets(data, changes);
    return { ...data, of: (id: string) => sets.get(id) };
  }, [data, changes]);
  return { ...answer, data: merged };
}

/** A coach's look at a client's gyms, or null without a client. Nothing is kept on the phone. */
export function useClientAvailability(clientId: string | null): Availability | undefined {
  const { account } = useAccount();
  const ask = useCallback(
    async (session: Session) => (clientId === null ? null : load(clientId)(session)),
    [clientId],
  );
  const { data } = useAnswer(null, account.id, ask);
  return useMemo(() => {
    if (!data) return undefined;
    const sets = mergeGymSets(data, []);
    return { ...data, of: (id: string) => sets.get(id) };
  }, [data]);
}

/** Saves which gyms have an exercise. `before` is what was known of it. */
export function saveGymSets(
  clientId: string,
  exerciseId: string,
  sets: GymSets,
  before: { updatedAt: string | null } | undefined,
): void {
  gymSets.save(clientId, exerciseId, sets, before?.updatedAt ?? null);
  save(clientId);
}

/** The gym the client trains at in a workout, or null when that isn't known or somewhere else. */
export function gymOf(
  gyms: readonly GymRecord[],
  picked: string | null | undefined,
): { gym: GymRecord | null; needsPick: boolean } {
  if (picked === null) return { gym: null, needsPick: false };
  const gym = gyms.find(({ id }) => id === picked) ?? (gyms.length === 1 ? gyms[0]! : null);
  return { gym, needsPick: gym === null && gyms.length > 1 };
}

/** Exercises to swap to: ones at this gym first, ones known not to be there last. */
export function sortByGym<T extends { id: string }>(
  options: readonly T[],
  availability: Availability | undefined,
  gym: GymRecord | null,
): T[] {
  if (!availability || !gym) return [...options];
  const rank = { yes: 0, unknown: 1, no: 2 } as const;
  const of = ({ id }: T) => rank[statusAt(availability.of(id), gym.id)];
  return options.toSorted((a, b) => of(a) - of(b));
}

export type GymEditError = "full" | "duplicate" | "failed";

/** Runs a change to the person's gyms, which needs a connection. Null: it was saved. */
async function editGyms(
  accountId: string,
  call: (
    session: Session,
  ) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>,
): Promise<GymEditError | null> {
  try {
    const session = await currentSession();
    if (session?.user.id !== accountId) return "failed";
    const res = await call(session);
    if (res.ok) return null;
    if (res.status !== 409) return "failed";
    const body = (await res.json()) as { error?: { code?: string } };
    return body.error?.code === "too_many_gyms" ? "full" : "duplicate";
  } catch {
    return "failed";
  }
}

export const addGym = (accountId: string, name: string) =>
  editGyms(accountId, (session) => api.me.gyms.$post({ json: { name } }, as(session)));

export const renameGym = (accountId: string, gymId: string, name: string) =>
  editGyms(accountId, (session) =>
    api.me.gyms[":gymId"].$patch({ param: { gymId }, json: { name } }, as(session)),
  );

export const removeGym = (accountId: string, gymId: string) =>
  editGyms(accountId, (session) =>
    api.me.gyms[":gymId"].$delete({ param: { gymId } }, as(session)),
  );
