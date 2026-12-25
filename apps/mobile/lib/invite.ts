import type { Session } from "@supabase/supabase-js";
import { api, as } from "./api";
import type { CoachProfile } from "./coaches";
import { currentSession } from "./supabase";

// Accepting a coach's invite (PRD §14.1). The coach's link holds the token after a "#".

/** The token in a pasted invite link or the message around it, or null when there is none. */
export const tokenFromLink = (text: string): string | null =>
  /(?:#|^\s*)([\w-]{43})(?![\w-])/.exec(text)?.[1] ?? null;

export type Invitation = {
  token: string;
  /** Empty when the coach has no name yet. */
  coachName: string;
  coachProfile: CoachProfile | null;
};

async function sessionOf(accountId: string): Promise<Session> {
  const session = await currentSession();
  if (session?.user.id !== accountId) throw new Error("no_session");
  return session;
}

/** Who sent an invite, or "unavailable" when it was used, has expired or never existed. */
export async function lookUpInvite(
  accountId: string,
  token: string,
): Promise<Invitation | "unavailable" | "failed"> {
  try {
    const res = await api.invites.lookup.$post({ json: { token } }, as(await sessionOf(accountId)));
    if (res.status === 200) {
      const { coachName, coachProfile } = await res.json();
      return { token, coachName, coachProfile };
    }
    return res.status === 404 || res.status === 422 ? "unavailable" : "failed";
  } catch {
    return "failed";
  }
}

export type Accepted = "accepted" | "unavailable" | "ownInvite" | "alreadyCoached" | "failed";

/** Accepts an invite. `trainNow` false keeps the plan the person trains with. */
export async function acceptInvite(
  accountId: string,
  token: string,
  trainNow: boolean,
): Promise<Accepted> {
  try {
    const res = await api.invites.accept.$post(
      { json: { token, trainNow } },
      as(await sessionOf(accountId)),
    );
    if (res.status === 200) return "accepted";
    if (res.status === 404) return "unavailable";
    if (res.status === 409) {
      return (await res.json()).error.code === "own_invite" ? "ownInvite" : "alreadyCoached";
    }
    return "failed";
  } catch {
    return "failed";
  }
}
