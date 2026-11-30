"use client";

import { formatRepRange, type LoadUnit, type PersonalRecord, type SetType } from "@formfuel/shared";
import { ChevronDown, Trophy } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatLoad, formatVolume } from "@/lib/format";
import { cn } from "@/lib/utils";

interface LoggedSet {
  id: string;
  exerciseId: string;
  exerciseName: string;
  swappedFromName: string | null;
  exercisePosition: number;
  position: number;
  setType: SetType;
  reps: number;
  loadKg: number;
  prescribedRepMin: number | null;
  prescribedRepMax: number | null;
  prescribedLoadKg: number | null;
  prescribedRir: number | null;
}

interface Session {
  id: string;
  localDate: string;
  title: string | null;
  startedAt: string;
  completedAt: string;
  volumeKg: number;
  prs: PersonalRecord[];
  sets: LoggedSet[];
}

interface History {
  sessions: Session[];
  nextBefore: string | null;
}

type Load =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; sessions: Session[]; nextBefore: string | null };

async function fetchPage(clientId: string, before?: string): Promise<History | null> {
  try {
    const res = await api.clients[":clientId"].sessions.$get({
      param: { clientId },
      query: before ? { before } : {},
    });
    if (!res.ok) return null;
    const page: History = await res.json();
    return page;
  } catch {
    return null;
  }
}

/** A calendar date as the client recorded it, "30 Nov 2026", never shifted by a time zone. */
function useLocalDate() {
  const format = useFormatter();
  return (localDate: string) =>
    format.dateTime(new Date(`${localDate}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
}

/**
 * The client's finished workouts for their coach (PRD §13): newest first, each with time, sets,
 * volume and PRs, and the sets logged against what was prescribed on demand.
 */
export function ClientSessions({
  clientId,
  name,
  unit,
  self = false,
}: {
  clientId: string;
  name: string;
  unit: LoadUnit;
  self?: boolean;
}) {
  const t = useTranslations("ClientSessions");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [older, setOlder] = useState<"idle" | "loading" | "failed">("idle");

  const reload = useCallback(async () => {
    setLoad({ kind: "loading" });
    const page = await fetchPage(clientId);
    setLoad(page ? { kind: "ready", ...page } : { kind: "failed" });
  }, [clientId]);

  useEffect(() => {
    let active = true;
    void fetchPage(clientId).then((page) => {
      if (active) setLoad(page ? { kind: "ready", ...page } : { kind: "failed" });
    });
    return () => {
      active = false;
    };
  }, [clientId]);

  async function loadOlder() {
    if (load.kind !== "ready" || !load.nextBefore) return;
    setOlder("loading");
    const page = await fetchPage(clientId, load.nextBefore);
    if (!page) return setOlder("failed");
    setOlder("idle");
    setLoad({
      kind: "ready",
      sessions: [...load.sessions, ...page.sessions],
      nextBefore: page.nextBefore,
    });
  }

  let body;
  if (load.kind === "loading") body = <LoadingState rows={2} />;
  else if (load.kind === "failed") {
    body = (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => void reload()}
      />
    );
  } else if (load.sessions.length === 0) {
    body = (
      <p className="text-muted-foreground text-base md:text-sm">
        {self ? t("emptySelf") : t("empty", { name })}
      </p>
    );
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-3">
          {load.sessions.map((session) => (
            <li key={session.id}>
              <SessionCard session={session} unit={unit} />
            </li>
          ))}
        </ul>
        {older === "failed" && <ErrorNotice>{t("olderFailed")}</ErrorNotice>}
        {load.nextBefore && (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full md:w-auto md:self-start"
            focusableWhenDisabled
            disabled={older === "loading"}
            onClick={() => void loadOlder()}
          >
            {older === "loading" ? t("loadingOlder") : t("loadOlder")}
          </Button>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="client-sessions" className="flex flex-col gap-3">
      <h3 id="client-sessions" className="text-base font-semibold">
        {t("heading")}
      </h3>
      {body}
    </section>
  );
}

function SessionCard({ session, unit }: { session: Session; unit: LoadUnit }) {
  const t = useTranslations("ClientSessions");
  const format = useFormatter();
  const localDate = useLocalDate();
  const [open, setOpen] = useState(false);

  const title = session.title ?? t("untitled");
  const date = localDate(session.localDate);
  const minutes = Math.max(
    1,
    Math.round((Date.parse(session.completedAt) - Date.parse(session.startedAt)) / 60_000),
  );
  const load = (kg: number) => formatLoad(format, kg, unit);
  const nameOf = (exerciseId: string) =>
    session.sets.find((set) => set.exerciseId === exerciseId)?.exerciseName ?? "";
  const setsId = `sets-${session.id}`;

  return (
    <article className="bg-surface flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-col gap-1">
        <h4 className="font-medium">{title}</h4>
        <p className="text-muted-foreground text-base tabular-nums md:text-sm">
          {t("summary", {
            date,
            minutes,
            sets: session.sets.length,
            volume: formatVolume(format, session.volumeKg, unit),
          })}
        </p>
      </div>

      {session.prs.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Trophy className="text-pr size-4" aria-hidden="true" />
          {t("prCount", { count: session.prs.length })}
        </p>
      )}

      <Button
        type="button"
        variant="ghost"
        className="h-11 gap-1 self-start px-2"
        aria-expanded={open}
        aria-controls={setsId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? t("hideSets") : t("showSets")}
        <ChevronDown
          className={cn(
            "size-4 transition-transform motion-reduce:transition-none",
            open && "rotate-180",
          )}
          aria-hidden="true"
        />
      </Button>
      {/* Always rendered, so the toggle's aria-controls names a real element. */}
      <div id={setsId} hidden={!open} className="flex max-w-xl flex-col gap-4">
        {open && (
          <>
            {session.prs.length > 0 && (
              <ul aria-label={t("prs")} className="flex flex-col gap-1 text-base md:text-sm">
                {session.prs.map((pr) => {
                  const exercise = nameOf(pr.exerciseId);
                  const line =
                    pr.kind === "load"
                      ? t("prLoad", { exercise, value: load(pr.value) })
                      : pr.kind === "e1rm"
                        ? t("prE1rm", { exercise, value: load(pr.value) })
                        : pr.loadKg === 0
                          ? t("prRepsBodyweight", { exercise, reps: pr.reps })
                          : t("prReps", { exercise, reps: pr.reps, load: load(pr.loadKg) });
                  const previous =
                    pr.kind === "reps"
                      ? t("prPreviousReps", { reps: pr.previous })
                      : t("prPrevious", { value: load(pr.previous) });
                  return (
                    <li key={`${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}>
                      {t("prLine", { line, previous })}
                    </li>
                  );
                })}
              </ul>
            )}
            <ExerciseSets sets={session.sets} unit={unit} />
          </>
        )}
      </div>
    </article>
  );
}

/** Sets grouped by exercise, each logged value beside its prescription. */
function ExerciseSets({ sets, unit }: { sets: LoggedSet[]; unit: LoadUnit }) {
  const t = useTranslations("ClientSessions");
  const format = useFormatter();
  const load = (kg: number) => formatLoad(format, kg, unit);

  // Consecutive sets of the same exercise at the same place in the day.
  const groups: LoggedSet[][] = [];
  for (const set of sets) {
    const last = groups.at(-1);
    const head = last?.[0];
    if (
      head &&
      head.exercisePosition === set.exercisePosition &&
      head.exerciseId === set.exerciseId
    ) {
      last.push(set);
    } else groups.push([set]);
  }

  const target = (set: LoggedSet) => {
    if (set.prescribedRepMin === null || set.prescribedRepMax === null) return t("noTarget");
    const reps = formatRepRange(set.prescribedRepMin, set.prescribedRepMax);
    const base =
      set.prescribedLoadKg === null
        ? t("target", { reps })
        : t("targetLoad", { reps, load: load(set.prescribedLoadKg) });
    return set.prescribedRir === null
      ? base
      : t("targetWithRir", { target: base, rir: set.prescribedRir });
  };

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const head = group[0]!;
        let counted = 0;
        return (
          <div key={`${head.exercisePosition}:${head.exerciseId}`} className="flex flex-col gap-2">
            <div className="flex flex-col">
              <h5 className="font-medium">{head.exerciseName}</h5>
              {head.swappedFromName && (
                <p className="text-muted-foreground text-sm">
                  {t("swappedFrom", { name: head.swappedFromName })}
                </p>
              )}
            </div>
            <ol className="flex flex-col divide-y rounded-md border">
              {group.map((set) => {
                if (set.setType !== "warmup") counted += 1;
                const label =
                  set.setType === "warmup"
                    ? t("warmup")
                    : set.setType === "drop"
                      ? t("dropSet", { number: counted })
                      : t("setNumber", { number: counted });
                return (
                  <li
                    key={set.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 px-3 py-2"
                  >
                    <span className="text-muted-foreground text-sm">{label}</span>
                    <span className="font-medium tabular-nums">
                      {t("logged", { reps: set.reps, load: load(set.loadKg) })}
                    </span>
                    <span className="text-muted-foreground col-span-2 text-sm tabular-nums">
                      {target(set)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
    </div>
  );
}
