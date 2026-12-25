import { type PlanDraft, toLocalDateString, toPlanDraft, toSavePayload } from "@formfuel/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback } from "react";
import { useAccount } from "./account";
import { api, as } from "./api";
import type { SaveResult } from "./autosave";
import { loadLibrary } from "./exercises";
import { currentSession } from "./supabase";
import { useAnswer } from "./use-answer";

// The coach's reusable plans (PRD §6.1). They need a connection: nothing is kept on the phone.

const loadPlans = async (session: Session) => {
  const res = await api.plans.$get({}, as(session));
  if (!res.ok) throw new Error("plans_failed");
  return (await res.json()).plans;
};
export type PlanSummary = Awaited<ReturnType<typeof loadPlans>>[number];

/** The coach's clients, and whether each is on one of their plans. */
const loadPlanClients = async (session: Session) => {
  const res = await api.clients.$get({}, as(session));
  if (!res.ok) throw new Error("clients_failed");
  return (await res.json()).clients;
};
export type PlanClient = Awaited<ReturnType<typeof loadPlanClients>>[number];

const loadPlansPage = async (session: Session) => {
  const [plans, clients] = await Promise.all([
    loadPlans(session),
    // Only for the nudge about clients without a plan: the plans show without it.
    loadPlanClients(session).catch(() => []),
  ]);
  return { plans, clients };
};

export function usePlans() {
  const { account } = useAccount();
  return useAnswer(null, account.id, loadPlans);
}

/** The plans with the clients who could be on one. */
export function usePlansPage() {
  const { account } = useAccount();
  return useAnswer(null, account.id, loadPlansPage);
}

/** Null when it is gone. */
const loadPlan = async (session: Session, planId: string) => {
  const askedAt = performance.now();
  const [res, library] = await Promise.all([
    api.plans[":id"].$get({ param: { id: planId } }, as(session)),
    loadLibrary(session),
  ]);
  if (res.status === 403 || res.status === 404) return null;
  if (!res.ok) throw new Error("plan_failed");
  return { plan: toPlanDraft(await res.json()), library, askedAt };
};

export function usePlan(planId: string) {
  const { account } = useAccount();
  const load = useCallback((session: Session) => loadPlan(session, planId), [planId]);
  return useAnswer(null, account.id, load);
}

async function sessionOf(accountId: string) {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  return session;
}

/** Makes an empty plan. Throws when it couldn't be made, or the answer was lost. */
export async function createPlan(accountId: string, title: string): Promise<string> {
  const session = await sessionOf(accountId);
  const res = await api.plans.$post({ json: { title } }, as(session));
  if (!res.ok) throw new Error("create_failed");
  return (await res.json()).id;
}

/** Makes an independent copy (PRD §6.1). */
export async function copyPlan(accountId: string, planId: string, title: string): Promise<string> {
  const session = await sessionOf(accountId);
  const res = await api.plans[":id"].copy.$post(
    { param: { id: planId }, json: { asTemplate: false, title } },
    as(session),
  );
  if (!res.ok) throw new Error("copy_failed");
  return (await res.json()).id;
}

export async function deletePlan(accountId: string, planId: string) {
  const session = await sessionOf(accountId);
  const res = await api.plans[":id"].$delete({ param: { id: planId } }, as(session));
  // Already gone is as good as deleted.
  if (!res.ok && res.status !== 404) throw new Error("delete_failed");
}

/**
 * Saves the whole plan. `dayIds` holds the server's id of each workout by the draft's own, and
 * learns those of new ones, so a later save keeps them.
 */
export async function savePlan(
  accountId: string,
  draft: PlanDraft,
  dayIds: Map<string, string>,
): Promise<SaveResult | "missing"> {
  const json = toSavePayload({
    ...draft,
    days: draft.days.map((day) => ({
      ...day,
      serverId: dayIds.get(day.clientId) ?? day.serverId,
    })),
  });
  if (!json.title || json.days.some((day) => !day.title)) return "incomplete";
  const session = await currentSession();
  if (session?.user.id !== accountId) return "failed";
  const res = await api.plans[":id"].$put(
    // The coach's today: a changed weekly target counts from this week (PRD §18).
    { param: { id: draft.id }, json: { ...json, localDate: toLocalDateString() } },
    as(session),
  );
  if (res.status === 403 || res.status === 404) return "missing";
  if (res.status === 409 || res.status === 422) return "refused";
  if (!res.ok) return "failed";
  const { days } = await res.json();
  for (const [index, { clientId }] of draft.days.entries()) {
    const saved = days[index];
    if (saved) dayIds.set(clientId, saved.id);
  }
  return "saved";
}

/** What would be saved, without the ids, to tell two drafts apart by content. */
const contentOf = (draft: PlanDraft) => {
  const { days, ...plan } = toSavePayload(draft);
  return JSON.stringify([
    plan,
    days.map(({ title, description, exercises }) => [title, description, exercises]),
  ]);
};
export const samePlan = (a: PlanDraft, b: PlanDraft) => contentOf(a) === contentOf(b);

/** The server's copy, with the ids this phone already uses for its workouts. */
export function withKnownDays(plan: PlanDraft, dayIds: ReadonlyMap<string, string>): PlanDraft {
  const known = new Map([...dayIds].map(([own, server]) => [server, own]));
  return {
    ...plan,
    days: plan.days.map((day) => ({ ...day, clientId: known.get(day.clientId) ?? day.clientId })),
  };
}
