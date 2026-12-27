"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { type Session, SessionCard } from "@/components/client-sessions";
import { ClientSubPage, SubPageHeader } from "@/components/client-workspace";
import { useSeenReplies } from "@/components/coach-replies";
import { useMe } from "@/components/me-provider";
import { type NoteReview, useNoteReview } from "@/components/note-reply";
import { ErrorState, LoadingState } from "@/components/states";
import { api } from "@/lib/api";

type Load = Session | "failed" | "missing";

async function fetchSession(clientId: string, sessionId: string): Promise<Load> {
  try {
    const res = await api.clients[":clientId"].sessions[":sessionId"].$get({
      param: { clientId, sessionId },
    });
    if (res.ok) return await res.json();
    return res.status >= 500 || res.status === 401 ? "failed" : "missing";
  } catch {
    return "failed";
  }
}

/** One workout, opened: what was logged, the notes on it and the replies (PRD §13, §15). */
function WorkoutRecord({
  clientId,
  sessionId,
  review,
  onShown,
}: {
  clientId: string;
  sessionId: string;
  review?: NoteReview;
  onShown?: () => void;
}) {
  const t = useTranslations("ClientSessions");
  const { state } = useMe();
  const [load, setLoad] = useState<Load | null>(null);

  const reload = useCallback(async () => {
    setLoad(null);
    setLoad(await fetchSession(clientId, sessionId));
  }, [clientId, sessionId]);

  useEffect(() => {
    let active = true;
    void fetchSession(clientId, sessionId).then((next) => {
      if (!active) return;
      setLoad(next);
      if (typeof next !== "string") onShown?.();
    });
    return () => {
      active = false;
    };
  }, [clientId, sessionId, onShown]);

  if (load === null || state.kind !== "ready") return <LoadingState rows={3} />;
  if (load === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => void reload()}
      />
    );
  }
  if (load === "missing") {
    return <p className="text-muted-foreground px-1 text-base">{t("workoutGone")}</p>;
  }
  return (
    <div className="w-full max-w-3xl">
      <SessionCard session={load} unit={state.me.unitPreference} review={review} alone />
    </div>
  );
}

/** For the coach, from a notification. */
export function CoachWorkoutRecord({
  clientId,
  sessionId,
}: {
  clientId: string;
  sessionId: string;
}) {
  const t = useTranslations("ClientSessions");
  const review = useNoteReview(clientId);
  return (
    <ClientSubPage clientId={clientId} title={t("workoutPage")}>
      {(who) => (
        <WorkoutRecord
          key={sessionId}
          clientId={clientId}
          sessionId={sessionId}
          review={who.self ? undefined : review}
        />
      )}
    </ClientSubPage>
  );
}

/** For the client, from Today or a notification. */
export function ClientWorkoutRecord({ sessionId }: { sessionId: string }) {
  const t = useTranslations("ClientSessions");
  const tProgress = useTranslations("Progress");
  const { state } = useMe();
  const [shown, setShown] = useState(false);
  const onShown = useCallback(() => setShown(true), []);
  useSeenReplies(sessionId, shown);
  return (
    <div className="flex w-full flex-col gap-5">
      <SubPageHeader
        title={t("workoutPage")}
        backHref="/profile/progress"
        backLabel={tProgress("pageTitle")}
      />
      {state.kind === "ready" ? (
        <WorkoutRecord
          key={sessionId}
          clientId={state.me.id}
          sessionId={sessionId}
          onShown={onShown}
        />
      ) : (
        <LoadingState rows={3} />
      )}
    </div>
  );
}
