"use client";

import {
  formatDuration,
  formatRepRange,
  isMuscle,
  type LoadUnit,
  type PersonalRecord,
  setsByExercise,
  type SetType,
  type ShareWorkoutData,
} from "@formfuel/shared";
import { Check, ChevronDown, CornerDownRight, Share2, TriangleAlert, Trophy } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { type NoteReply, type NoteReview, useNoteReply } from "@/components/note-reply";
import { ShareStudioSheet } from "@/components/share-studio";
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
  durationSeconds: number | null;
  prescribedRepMin: number | null;
  prescribedRepMax: number | null;
  prescribedLoadKg: number | null;
  prescribedRir: number | null;
  prescribedDurationSeconds: number | null;
}

interface SessionNote {
  id: string;
  /** The exercise's position in the day, or null for the whole workout. */
  exercisePosition: number | null;
  kind: "note" | "pain";
  body: string;
  subjectName: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
  /** For the client every coach's, for a coach their own. */
  replies: NoteReply[];
}

export interface Session {
  id: string;
  localDate: string;
  title: string | null;
  startedAt: string;
  /** Null while the workout isn't finished; the history only has finished ones. */
  completedAt: string | null;
  volumeKg: number;
  readinessEnergy: number | null;
  readinessSoreness: number | null;
  notes: SessionNote[];
  primaryMuscles?: string[];
  secondaryMuscles?: string[];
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
  review,
}: {
  clientId: string;
  name: string;
  unit: LoadUnit;
  self?: boolean;
  /** For the client's coach: lets them reply to notes, and follows what they did meanwhile. */
  review?: NoteReview;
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
        <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:gap-4">
          {load.sessions.map((session) => (
            <li key={session.id}>
              <SessionCard session={session} unit={unit} review={review} self={self} />
            </li>
          ))}
        </ul>
        {older === "failed" && <ErrorNotice>{t("olderFailed")}</ErrorNotice>}
        {load.nextBefore && (
          <Button
            type="button"
            variant="secondary"
            className="h-11 self-center rounded-full px-5 font-semibold"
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
      <h2 id="client-sessions" className="px-1 text-lg font-semibold tracking-tight">
        {t("heading")}
      </h2>
      {body}
    </section>
  );
}

export function SessionCard({
  session,
  unit,
  review,
  alone = false,
  self = false,
}: {
  session: Session;
  unit: LoadUnit;
  review: NoteReview | undefined;
  /** The only workout on its page: everything shows. */
  alone?: boolean;
  /** True when viewing the signed-in user's own workout history. */
  self?: boolean;
}) {
  const t = useTranslations("ClientSessions");
  const tShare = useTranslations("ShareStudio");
  const format = useFormatter();
  const localDate = useLocalDate();
  const [toggled, setToggled] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const open = alone || toggled;
  const Title = alone ? "h2" : "h3";

  const title = session.title ?? t("untitled");
  const date = localDate(session.localDate);
  const durationMinutes =
    session.completedAt === null
      ? null
      : Math.max(
          1,
          Math.round((Date.parse(session.completedAt) - Date.parse(session.startedAt)) / 60_000),
        );
  const totals = {
    date,
    sets: session.sets.length,
    volume: formatVolume(format, session.volumeKg, unit),
  };
  const load = (kg: number) => formatLoad(format, kg, unit);
  const nameOf = (exerciseId: string) =>
    session.sets.find((set) => set.exerciseId === exerciseId)?.exerciseName ?? "";
  const setsId = `sets-${session.id}`;
  const canShare = self && !review && session.completedAt !== null;

  const sharePayload: ShareWorkoutData | null =
    canShare && durationMinutes !== null
      ? {
          kind: "workout",
          title,
          localDate: session.localDate,
          durationMinutes,
          setsCompleted: session.sets.length,
          volumeKg: session.volumeKg,
          unit,
          primaryMuscles: (session.primaryMuscles ?? []).filter(isMuscle),
          secondaryMuscles: (session.secondaryMuscles ?? []).filter(isMuscle),
          exercises: setsByExercise(session.sets).map((group) => {
            const top = group
              .filter(({ set }) => set.setType !== "warmup")
              .reduce<{ loadKg: number; reps: number } | null>(
                (best, { set }) =>
                  !best ||
                  set.loadKg > best.loadKg ||
                  (set.loadKg === best.loadKg && set.reps > best.reps)
                    ? { loadKg: set.loadKg, reps: set.reps }
                    : best,
                null,
              );
            return {
              name: group[0]?.set.exerciseName ?? "",
              sets: group.length,
              topSetLabel:
                top && top.loadKg > 0 && top.reps > 0
                  ? tShare("prSet", { load: load(top.loadKg), reps: top.reps })
                  : undefined,
            };
          }),
          prs: session.prs.map((r) => ({
            exerciseName: nameOf(r.exerciseId),
            detail:
              r.kind === "e1rm"
                ? load(r.value)
                : r.kind === "load"
                  ? tShare("prSet", { load: load(r.loadKg), reps: r.reps })
                  : tShare("prRepsValue", { reps: r.value }),
          })),
        }
      : null;

  return (
    <article className="summary-card flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Title className="text-lg font-semibold tracking-tight">{title}</Title>
          <p className="text-muted-foreground text-base tabular-nums md:text-sm">
            {durationMinutes === null
              ? t("summaryUnfinished", totals)
              : t("summary", { ...totals, minutes: durationMinutes })}
          </p>
        </div>
        {sharePayload && (
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={tShare("button")}
              onClick={() => setShareOpen(true)}
              className="min-h-10 shrink-0 gap-1.5 rounded-full px-3"
            >
              <Share2 className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{tShare("button")}</span>
            </Button>
            <ShareStudioSheet open={shareOpen} onOpenChange={setShareOpen} payload={sharePayload} />
          </>
        )}
      </div>

      {(session.readinessEnergy !== null || session.readinessSoreness !== null) && (
        <p className="text-muted-foreground text-base tabular-nums md:text-sm">
          {t("readiness", {
            parts: format.list(
              [
                session.readinessEnergy !== null &&
                  t("readinessEnergy", { value: session.readinessEnergy }),
                session.readinessSoreness !== null &&
                  t("readinessSoreness", { value: session.readinessSoreness }),
              ].filter((part): part is string => Boolean(part)),
            ),
          })}
        </p>
      )}

      {session.notes.length > 0 && (
        <SessionNotes
          notes={session.notes}
          review={review}
          exerciseName={(position) =>
            session.sets.find((set) => set.exercisePosition === position)?.exerciseName ??
            t("unknownExercise")
          }
        />
      )}

      {session.prs.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <Trophy className="text-pr size-4" aria-hidden="true" />
          {t("prCount", { count: session.prs.length })}
        </p>
      )}

      {!alone && (
        <Button
          type="button"
          variant="ghost"
          className="-mb-2 -ml-2 h-11 gap-1 self-start rounded-full px-3"
          aria-expanded={open}
          aria-controls={setsId}
          onClick={() => setToggled((value) => !value)}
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
      )}
      {/* Always rendered, so the toggle's aria-controls names a real element. */}
      <div id={setsId} hidden={!open} className="flex w-full flex-col gap-4">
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

  const target = (set: LoggedSet) => {
    if (set.prescribedDurationSeconds != null) {
      return t("targetDuration", { duration: formatDuration(set.prescribedDurationSeconds) });
    }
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
      {setsByExercise(sets).map((group) => {
        const head = group[0]!.set;
        return (
          <div key={`${head.exercisePosition}:${head.exerciseId}`} className="flex flex-col gap-2">
            <div className="flex flex-col">
              <h4 className="font-semibold">{head.exerciseName}</h4>
              {head.swappedFromName && (
                <p className="text-muted-foreground text-sm">
                  {t("swappedFrom", { name: head.swappedFromName })}
                </p>
              )}
            </div>
            <ol className="flex flex-col divide-y">
              {group.map(({ set, number }) => {
                const label =
                  number === null
                    ? t("warmup")
                    : t(set.setType === "drop" ? "dropSet" : "setNumber", { number });
                return (
                  <li
                    key={set.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 py-2"
                  >
                    <span className="text-muted-foreground text-sm">{label}</span>
                    <span className="font-medium tabular-nums">
                      {set.durationSeconds != null
                        ? formatDuration(set.durationSeconds)
                        : set.loadKg > 0
                          ? t("logged", { reps: set.reps, load: load(set.loadKg) })
                          : t("loggedReps", { reps: set.reps })}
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

/**
 * The client's notes and pain flags on a workout (PRD §15). Each pain flag is marked with a word
 * and an icon as well as color; open ones are acknowledged from the review list above, or by
 * replying. The coach's reply shows under the note, for both.
 */
function SessionNotes({
  notes,
  review,
  exerciseName,
}: {
  notes: SessionNote[];
  review: NoteReview | undefined;
  exerciseName: (position: number) => string;
}) {
  const t = useTranslations("ClientSessions");
  return (
    <ul aria-label={t("notes")} className="flex flex-col gap-2">
      {notes.map((note) => {
        const pain = note.kind === "pain";
        const open = pain && !(review?.reviewed.get(note.id) ?? note.acknowledgedAt !== null);
        // An API from before replies sends none.
        const replies: NoteReply[] = note.replies ?? [];
        // The name kept with the note, else today's: a note from before names were kept.
        const about =
          note.exercisePosition === null
            ? t("noteWholeWorkout")
            : (note.subjectName ?? exerciseName(note.exercisePosition));
        return (
          <li
            key={note.id}
            className={cn(
              "flex flex-col gap-1 rounded-2xl p-3.5",
              open ? "bg-danger/15" : "bg-surface-raised",
            )}
          >
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              {pain && (
                <span
                  className={cn(
                    "flex items-center gap-1 font-medium",
                    open ? "text-danger" : "text-muted-foreground",
                  )}
                >
                  <TriangleAlert className="size-4" aria-hidden="true" />
                  {t("painFlag")}
                </span>
              )}
              <span className="text-muted-foreground">{about}</span>
              {pain && !open && (
                <span className="text-muted-foreground flex items-center gap-1">
                  <Check className="size-4" aria-hidden="true" />
                  {t("acknowledged")}
                </span>
              )}
            </p>
            <p className="text-base break-words whitespace-pre-line md:text-sm">{note.body}</p>
            {review ? (
              <CoachReply note={note} about={about} review={review} />
            ) : (
              replies.map((reply) => (
                <ReplyLine
                  key={reply.id}
                  who={t("replyFrom", { name: reply.coachName || t("yourCoach") })}
                  body={reply.body}
                />
              ))
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ReplyLine({ who, body }: { who: string; body: string }) {
  return (
    <div className="mt-1.5 flex gap-2">
      <CornerDownRight
        className="text-muted-foreground mt-0.5 size-4 shrink-0"
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-muted-foreground text-sm">{who}</p>
        <p className="text-base break-words whitespace-pre-line md:text-sm">{body}</p>
      </div>
    </div>
  );
}

/** The coach's own reply under a note, and the way to write or change it. */
function CoachReply({
  note,
  about,
  review,
}: {
  note: SessionNote;
  /** What the note is on, to tell the buttons apart. */
  about: string;
  review: NoteReview;
}) {
  const t = useTranslations("ClientSessions");
  const { openFor, sheet } = useNoteReply(review);
  const changed = review.replies.get(note.id);
  const reply = changed === undefined ? (note.replies?.[0] ?? null) : changed;
  return (
    <>
      {reply && <ReplyLine who={t("youReplied")} body={reply.body} />}
      <Button
        type="button"
        variant="ghost"
        className="-mb-2 -ml-2 h-11 self-start rounded-full px-3"
        aria-label={t(reply ? "changeReplyTo" : "replyTo", { about })}
        onClick={() => openFor({ id: note.id, kind: note.kind, body: note.body, reply })}
      >
        {reply ? t("changeReply") : t("reply")}
      </Button>
      {sheet}
    </>
  );
}
