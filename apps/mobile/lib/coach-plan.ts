import type { Session } from "@supabase/supabase-js";
import { useAccount } from "./account";
import { api, as } from "./api";
import { useAnswer } from "./use-answer";

const loadPlan = async (session: Session) => {
  const res = await api.me["coach-plan"].$get({}, as(session));
  if (!res.ok) throw new Error("coach_plan_failed");
  return res.json();
};

/** The signed-in coach's plan and how many clients they have (PRD §14.3). */
export const useCoachPlan = () => useAnswer(null, useAccount().account.id, loadPlan);
