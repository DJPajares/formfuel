"use client";

import { DESCRIPTION_MAX, estimateDayMinutes, hardSetCount } from "@formfuel/shared";
import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/client-workspace";
import { useMe } from "@/components/me-provider";
import { SessionEditor } from "@/components/plan-builder/session-editor";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import {
  type ApiPlanDetail,
  type ExerciseOption,
  type PlanDayDraft,
  type PlanExerciseDraft,
  toDayDraft,
  toDaySavePayload,
} from "@/lib/plan-types";
import { cn } from "@/lib/utils";

/** Title fields edited in place: they look like text until hovered or focused. */
const GHOST_INPUT =
  "-ml-2 border-transparent bg-transparent px-2 shadow-none hover:bg-surface-raised focus-visible:bg-surface-raised dark:bg-transparent dark:hover:bg-surface-raised";

type SaveState = "saved" | "saving" | "needsTitle" | "error";

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "missing" }
  | { kind: "ready"; localDate: string; locked: boolean };

const pickerDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/**
 * One session on a client's calendar (PRD §8.3), edited on its own: its title, notes and
 * exercises, with the same exercise editor as the plan builder. Each date is its own session, so
 * changes here never reach another date or the coach's plans. Changes save as the coach goes.
 */
export function SessionPage({ clientId, scheduledId }: { clientId: string; scheduledId: string }) {
  const t = useTranslations("Session");
  const tBuilder = useTranslations("PlanBuilder");
  const format = useFormatter();
  const { state: meState } = useMe();
  const unit = meState.kind === "ready" ? meState.me.unitPreference : "kg";
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [draft, setDraft] = useState<PlanDayDraft | null>(null);
  const [options, setOptions] = useState<ExerciseOption[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const back = `/coach/clients/${clientId}/plan`;

  const draftRef = useRef<PlanDayDraft | null>(null);
  const dirtySeq = useRef(0);
  const savedSeq = useRef(0);
  const inFlight = useRef(false);
  const saveRequested = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushSave = useCallback(async () => {
    if (inFlight.current) {
      saveRequested.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        saveRequested.current = false;
        const current = draftRef.current;
        if (!current) break;
        const seq = dirtySeq.current;
        if (current.title.trim().length === 0) {
          if (seq === dirtySeq.current) setSaveState("needsTitle");
          continue;
        }
        setSaveState("saving");
        try {
          // The session's own address names it: the day id isn't sent.
          const { title, description, exercises } = toDaySavePayload(current);
          const res = await api.clients[":clientId"].schedule[":scheduledId"].session.$put({
            param: { clientId, scheduledId },
            json: { title, description, exercises },
          });
          if (res.status === 409) {
            // The client started it meanwhile: it stays as they have it.
            setLoad((prev) => (prev.kind === "ready" ? { ...prev, locked: true } : prev));
            savedSeq.current = dirtySeq.current;
            break;
          }
          if (res.status === 404 || res.status === 403) {
            setLoad({ kind: "missing" });
            savedSeq.current = dirtySeq.current;
            break;
          }
          if (!res.ok) {
            if (seq === dirtySeq.current) setSaveState("error");
          } else if (seq === dirtySeq.current) {
            savedSeq.current = seq;
            setSaveState("saved");
          }
        } catch {
          if (seq === dirtySeq.current) setSaveState("error");
        }
      } while (saveRequested.current);
    } finally {
      inFlight.current = false;
    }
  }, [clientId, scheduledId]);

  useEffect(() => {
    if (load.kind !== "loading") return;
    let active = true;
    void Promise.all([
      api.clients[":clientId"].schedule[":scheduledId"].session.$get({
        param: { clientId, scheduledId },
      }),
      api.exercises.$get({ query: { recent: "1" } }),
    ])
      .then(async ([sessionRes, exRes]) => {
        if (!active) return;
        if (sessionRes.status === 404 || sessionRes.status === 403) {
          setLoad({ kind: "missing" });
          return;
        }
        if (!sessionRes.ok || !exRes.ok) {
          setLoad({ kind: "failed" });
          return;
        }
        const session = await sessionRes.json();
        const { exercises, recentIds: recent } = (await exRes.json()) as {
          exercises: ExerciseOption[];
          recentIds: string[];
        };
        if (!active) return;
        const initial = toDayDraft(session.day as ApiPlanDetail["days"][number]);
        draftRef.current = initial;
        setDraft(initial);
        setOptions(exercises);
        setRecentIds(recent);
        setLoad({ kind: "ready", localDate: session.localDate, locked: session.locked });
      })
      .catch(() => {
        if (active) setLoad({ kind: "failed" });
      });
    return () => {
      active = false;
    };
  }, [clientId, scheduledId, load.kind]);

  // Leaving the page saves what's pending, so the last change isn't lost.
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (savedSeq.current !== dirtySeq.current) void flushSave();
    },
    [flushSave],
  );

  // Closing the tab with a change not yet saved asks first.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (savedSeq.current !== dirtySeq.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function mutate(updater: (prev: PlanDayDraft) => PlanDayDraft) {
    const prev = draftRef.current;
    if (!prev) return;
    const next = updater(prev);
    draftRef.current = next;
    setDraft(next);
    ++dirtySeq.current;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void flushSave();
    }, 600);
  }

  if (load.kind === "loading") return <LoadingState rows={3} />;
  if (load.kind === "failed") {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href={back} label={t("back")} />
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setLoad({ kind: "loading" })}
        />
      </div>
    );
  }
  if (load.kind === "missing" || !draft) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink href={back} label={t("back")} />
        <h1 className="text-2xl font-extrabold tracking-tight">{t("missingTitle")}</h1>
        <p className="text-muted-foreground text-base md:text-sm">{t("missingBody")}</p>
      </div>
    );
  }

  const date = format.dateTime(pickerDate(load.localDate), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const titleMissing = draft.title.trim().length === 0;
  const minutes = estimateDayMinutes(
    draft.exercises.map((e) => ({
      restSeconds: e.restSeconds,
      supersetGroup: e.supersetGroup,
      sets: e.sets,
    })),
  );

  return (
    <div className="flex w-full max-w-3xl flex-col gap-5 lg:max-w-6xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href={back} label={t("back")} />
        <h1 className="sr-only">{t("pageTitle")}</h1>
        {!load.locked && (
          <div className="flex items-center gap-2">
            <output
              className={cn(
                "flex items-center gap-2 px-1 text-sm",
                saveState === "needsTitle" || saveState === "error"
                  ? "text-danger font-medium"
                  : "text-muted-foreground",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  saveState === "saving" && "bg-primary motion-safe:animate-pulse",
                  saveState === "saved" && "bg-success",
                  (saveState === "needsTitle" || saveState === "error") && "bg-danger",
                )}
              />
              {saveState === "saving"
                ? tBuilder("statusSaving")
                : saveState === "needsTitle"
                  ? tBuilder("statusNeedsTitle")
                  : saveState === "error"
                    ? t("statusError")
                    : tBuilder("statusSaved")}
            </output>
            {saveState === "error" && (
              <Button
                type="button"
                variant="outline"
                className="h-11 gap-1.5 lg:h-9"
                onClick={() => void flushSave()}
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                {tBuilder("retrySave")}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        <p className="text-primary text-sm font-semibold">{date}</p>
        {load.locked ? (
          <>
            <p className="text-2xl font-extrabold tracking-tight md:text-3xl">{draft.title}</p>
            <p className="text-muted-foreground text-base md:text-sm">{t("lockedBody")}</p>
          </>
        ) : (
          <>
            <Label htmlFor="session-title" className="sr-only">
              {t("titleLabel")}
            </Label>
            <Input
              id="session-title"
              type="text"
              maxLength={120}
              required
              aria-invalid={titleMissing || undefined}
              placeholder={tBuilder("dayTitlePlaceholder")}
              className={cn(GHOST_INPUT, "h-12 text-2xl font-bold tracking-tight md:text-3xl")}
              value={draft.title}
              onChange={(event) => mutate((prev) => ({ ...prev, title: event.target.value }))}
            />
            <Label htmlFor="session-description" className="sr-only">
              {tBuilder("dayDescriptionLabel")}
            </Label>
            <Textarea
              id="session-description"
              rows={2}
              maxLength={DESCRIPTION_MAX}
              placeholder={tBuilder("dayDescriptionPlaceholder")}
              className={cn(
                GHOST_INPUT,
                "text-muted-foreground min-h-9 resize-none py-1.5 text-base md:text-sm",
              )}
              value={draft.description}
              onChange={(event) => mutate((prev) => ({ ...prev, description: event.target.value }))}
            />
            <p className="text-muted-foreground text-sm">
              {tBuilder("dayStats", {
                exercises: draft.exercises.length,
                sets: hardSetCount(draft.exercises),
                minutes,
              })}
            </p>
          </>
        )}
      </div>

      {!load.locked && (
        <>
          <p className="bg-primary/10 text-foreground rounded-2xl px-4 py-3 text-sm leading-relaxed">
            {t("onlyThisDate")}
          </p>
          <section
            aria-label={t("exercisesLabel")}
            className="flex min-w-0 flex-col gap-4 md:bg-card/50 md:rounded-3xl md:border md:p-5"
          >
            <SessionEditor
              sessionKey={draft.clientId}
              exercises={draft.exercises}
              options={options}
              recentIds={recentIds}
              unit={unit}
              clientId={clientId}
              sessionTitle={draft.title.trim() || tBuilder("untitledDay")}
              update={(_key, updater: (list: PlanExerciseDraft[]) => PlanExerciseDraft[]) =>
                mutate((prev) => ({ ...prev, exercises: updater(prev.exercises) }))
              }
              onExerciseCreated={(option) => setOptions((prev) => [...prev, option])}
            />
          </section>
        </>
      )}
    </div>
  );
}
