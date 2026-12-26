"use client";

import { addDays, type LoadUnit, toDisplayLoad, toLocalDateString, weekOf } from "@formfuel/shared";
import { Check, Heart, Trophy } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { createContext, use, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { SubPageHeader } from "@/components/client-workspace";
import { ErrorNotice } from "@/components/error-notice";
import { useMe } from "@/components/me-provider";
import { useNoteReply } from "@/components/note-reply";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  type Digest,
  type DigestSection,
  digestRootHref,
  digestSectionHref,
  fetchDigest,
  parseWeekParam,
  utcDate,
} from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { formatLoad } from "@/lib/format";
import { cn } from "@/lib/utils";

interface PainFlag {
  id: string;
  body: string;
  createdAt: string;
  wholeWorkout: boolean;
  subjectName: string | null;
  localDate: string;
  sessionTitle: string | null;
}

async function fetchPainFlags(clientId: string): Promise<PainFlag[] | null> {
  try {
    const res = await api.clients[":clientId"]["pain-flags"].$get({ param: { clientId } });
    if (!res.ok) return null;
    return (await res.json()).flags;
  } catch {
    return null;
  }
}

const noopSubscribe = () => () => {};
const getClientWeek = () => weekOf(toLocalDateString()).start;
const getServerWeek = () => null;

/** Whose week this is, shown above every sub-page title. Null until known, or if it can't load. */
const ClientNameContext = createContext<string | null>(null);

/** The client's name as the coach sees it: their own name, or the coach's invite label. A solo
 *  user looking at their own week uses their own name. */
function useClientName(clientId: string, me: { id: string; displayName: string } | null) {
  const own = me?.id === clientId ? me.displayName || null : undefined;
  const [fetched, setFetched] = useState<{ clientId: string; name: string | null } | null>(null);
  useEffect(() => {
    if (own !== undefined) return;
    let active = true;
    void api.coach.clients
      .$get()
      .then(async (res) => (res.ok ? await res.json() : []))
      .catch(() => [])
      .then((clients) => {
        const name = clients.find((client) => client.clientId === clientId)?.name ?? null;
        if (active) setFetched({ clientId, name });
      });
    return () => {
      active = false;
    };
  }, [clientId, own]);
  if (own !== undefined) return own;
  return fetched?.clientId === clientId ? fetched.name : null;
}

export function WeeklyDigestDetail({
  clientId,
  section,
}: {
  clientId: string;
  section: DigestSection;
}) {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const searchParams = useSearchParams();
  const { state: meState } = useMe();
  const clientName = useClientName(clientId, meState.kind === "ready" ? meState.me : null);

  const unit: LoadUnit = meState.kind === "ready" ? meState.me.unitPreference : "kg";
  // Resolve the viewer's local week on the client only so UTC SSR and UTC+8 clients never mismatch.
  const thisWeek = useSyncExternalStore(noopSubscribe, getClientWeek, getServerWeek);

  const week = thisWeek ? parseWeekParam(searchParams.get("week"), thisWeek) : null;

  const [attempt, setAttempt] = useState(0);
  const key = week ? `${clientId}:${week}:${attempt}` : null;
  const [result, setResult] = useState<{ key: string; digest: Digest | null } | null>(null);
  const digest = key && result?.key === key ? result.digest : undefined;

  useEffect(() => {
    if (!week || !key) return;
    let active = true;
    void fetchDigest(clientId, week).then((next) => {
      if (active) setResult({ key, digest: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, week, key]);

  if (!week) {
    return (
      <div className="flex w-full flex-col gap-5">
        <LoadingState rows={3} />
      </div>
    );
  }

  const range = format.dateTimeRange(utcDate(week), utcDate(addDays(week, 6)), {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const backHref = digestRootHref(clientId, week);

  if (digest === undefined || meState.kind === "loading") {
    return (
      <div className="flex w-full flex-col gap-5">
        <DetailHeader title={t("heading")} subtitle={range} backHref={backHref} />
        <LoadingState rows={3} />
      </div>
    );
  }

  if (digest === null) {
    return (
      <div className="flex w-full flex-col gap-5">
        <DetailHeader title={t("heading")} subtitle={range} backHref={backHref} />
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      </div>
    );
  }

  return (
    <ClientNameContext value={clientName}>
      <div className="digest-fade-in flex w-full flex-col gap-5">
        {section === "workouts" && (
          <WorkoutsDetail
            clientId={clientId}
            week={week}
            range={range}
            backHref={backHref}
            digest={digest}
          />
        )}
        {section === "prs" && (
          <PrsDetail range={range} backHref={backHref} digest={digest} unit={unit} />
        )}
        {section === "care" && (
          <CareDetail
            key={`${clientId}:${week}`}
            clientId={clientId}
            range={range}
            backHref={backHref}
            digest={digest}
          />
        )}
        {section === "readiness" && (
          <ReadinessDetail range={range} backHref={backHref} digest={digest} />
        )}
      </div>
    </ClientNameContext>
  );
}

function DetailHeader({
  title,
  subtitle,
  backHref,
  headingRef,
}: {
  title: string;
  subtitle: string;
  backHref: string;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}) {
  const t = useTranslations("Digest");
  const clientName = use(ClientNameContext);
  return (
    <div className="flex flex-col gap-2">
      <SubPageHeader
        title={title}
        description={clientName ?? undefined}
        backHref={backHref}
        backLabel={t("backToWeek")}
        headingRef={headingRef}
      />
      <p className="text-muted-foreground px-1 text-base tabular-nums">{subtitle}</p>
    </div>
  );
}

function WorkoutsDetail({
  clientId,
  week,
  range,
  backHref,
  digest,
}: {
  clientId: string;
  week: string;
  range: string;
  backHref: string;
  digest: Digest;
}) {
  const t = useTranslations("Digest");
  const ts = useTranslations("ClientSessions");
  const format = useFormatter();

  const summary =
    digest.target !== null
      ? t("workoutsPageSubtitle", { done: digest.completed, target: digest.target })
      : t("workoutsPageSubtitleNoTarget", { count: digest.completed });
  const subtitle = t("subtitleWithRange", { summary, range });

  const day = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  return (
    <>
      <DetailHeader title={t("workoutsPageTitle")} subtitle={subtitle} backHref={backHref} />

      {digest.workouts.length === 0 ? (
        <div className="summary-card flex flex-col items-center gap-2 p-8 text-center">
          <h2 className="text-base font-semibold">{t("workoutsEmptyTitle")}</h2>
          <p className="text-muted-foreground max-w-sm text-base md:text-sm">
            {t("workoutsEmptyBody")}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {digest.workouts.map((session) => (
            <li
              key={session.id}
              className="summary-card flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-primary text-sm font-semibold tabular-nums">
                    {day(session.localDate)}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-sm font-medium",
                      session.completed
                        ? "bg-success/15 text-success"
                        : "bg-warning/15 text-warning",
                    )}
                  >
                    {session.completed ? t("completedBadge") : t("inProgressBadge")}
                  </span>
                </div>
                <h2 className="text-base font-semibold tracking-tight">
                  {session.title ?? ts("untitled")}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
                {session.readinessEnergy !== null && (
                  <span className="bg-surface-raised rounded-full px-3 py-1 font-medium">
                    {t("energyShort", { value: session.readinessEnergy })}
                  </span>
                )}
                {session.readinessSoreness !== null && (
                  <span className="bg-surface-raised text-muted-foreground rounded-full px-3 py-1 font-medium">
                    {t("sorenessShort", { value: session.readinessSoreness })}
                  </span>
                )}
                {session.prCount > 0 && (
                  <Link
                    href={digestSectionHref(clientId, "prs", week)}
                    className="bg-pr/15 text-pr focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 font-semibold outline-none focus-visible:ring-2 lg:min-h-8 lg:px-3"
                  >
                    <Trophy className="size-4" aria-hidden="true" />
                    {t("prBadge", { count: session.prCount })}
                  </Link>
                )}
                {session.painFlags > 0 && (
                  <Link
                    href={digestSectionHref(clientId, "care", week)}
                    className="bg-danger/15 text-danger focus-visible:ring-ring inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 font-semibold outline-none focus-visible:ring-2 lg:min-h-8 lg:px-3"
                  >
                    <Heart className="size-4" aria-hidden="true" />
                    {t("careNoteBadge", { count: session.painFlags })}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {digest.missed.length > 0 && (
        <section aria-labelledby="digest-missed" className="flex flex-col gap-3">
          <h2 id="digest-missed" className="text-muted-foreground text-sm font-semibold">
            {t("missedHeading")}
          </h2>
          <ul className="flex flex-col gap-3">
            {digest.missed.map((entry) => (
              <li key={entry.id} className="summary-card flex flex-wrap items-center gap-2">
                <span className="text-primary text-sm font-semibold tabular-nums">
                  {day(entry.localDate)}
                </span>
                <span className="bg-warning/15 text-warning rounded-full px-2.5 py-0.5 text-sm font-medium">
                  {t("missedBadge")}
                </span>
                <h3 className="w-full text-base font-semibold tracking-tight">{entry.title}</h3>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function PrsDetail({
  range,
  backHref,
  digest,
  unit,
}: {
  range: string;
  backHref: string;
  digest: Digest;
  unit: LoadUnit;
}) {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const load = (kg: number) => formatLoad(format, kg, unit);
  const subtitle = t("subtitleWithRange", {
    summary: t("prsPageSubtitle", { count: digest.prs.length }),
    range,
  });

  const day = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  return (
    <>
      <DetailHeader title={t("prsPageTitle")} subtitle={subtitle} backHref={backHref} />

      {digest.prs.length === 0 ? (
        <div className="summary-card flex flex-col items-center gap-2 p-8 text-center">
          <div className="bg-surface-raised text-muted-foreground flex size-11 items-center justify-center rounded-full">
            <Trophy className="size-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold">{t("prsEmptyTitle")}</h2>
          <p className="text-muted-foreground max-w-sm text-base md:text-sm">{t("prsEmptyBody")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {digest.prs.map((pr) => {
            const kindLabel =
              pr.kind === "load"
                ? t("prKindLoad")
                : pr.kind === "e1rm"
                  ? t("prKindE1rm")
                  : t("prKindReps");

            const heroValue = pr.kind === "reps" ? format.number(pr.reps) : load(pr.value);

            const diff = pr.value - pr.previous;
            const deltaText =
              pr.kind === "reps"
                ? Math.round(diff) > 0
                  ? t("prDeltaReps", { delta: Math.round(diff) })
                  : null
                : diff > 0 && toDisplayLoad(diff, unit) > 0
                  ? t("prDeltaLoad", { delta: load(diff) })
                  : null;

            const setDetail =
              pr.loadKg === 0
                ? t("prDetailBodyweight", { reps: pr.reps })
                : t("prDetailSet", { reps: pr.reps, load: load(pr.loadKg) });

            const prevValue = pr.kind === "reps" ? format.number(pr.previous) : load(pr.previous);

            return (
              <li
                key={`${pr.sessionId}:${pr.exerciseId}:${pr.kind}:${pr.loadKg}`}
                className="summary-card flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="bg-pr/15 text-pr inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
                      <Trophy className="size-3.5" aria-hidden="true" />
                      {kindLabel}
                    </span>
                    <h2 className="mt-2 truncate text-base font-semibold">{pr.exerciseName}</h2>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-sm tabular-nums">
                    {day(pr.localDate)}
                  </span>
                </div>

                <div className="flex items-baseline gap-2.5">
                  <span className="text-3xl font-bold tracking-tight tabular-nums">
                    {heroValue}
                  </span>
                  {deltaText && (
                    <span className="bg-success/15 text-success rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums">
                      {deltaText}
                    </span>
                  )}
                </div>

                <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm tabular-nums">
                  <span>{setDetail}</span>
                  <span>{t("prPrevious", { value: prevValue })}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function CareDetail({
  clientId,
  range,
  backHref,
  digest,
}: {
  clientId: string;
  range: string;
  backHref: string;
  digest: Digest;
}) {
  const t = useTranslations("Digest");
  const tp = useTranslations("PainFlags");
  const format = useFormatter();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { state } = useMe();
  // Nobody to answer when coaching yourself.
  const self = state.kind === "ready" && state.me.id === clientId;

  const [loadAttempt, setLoadAttempt] = useState(0);
  const loadKey = `${clientId}:${loadAttempt}`;
  const [loaded, setLoaded] = useState<{ key: string; flags: PainFlag[] | null } | null>(null);
  const flags = loaded?.key === loadKey ? loaded.flags : undefined;

  const [reviewed, setReviewed] = useState<PainFlag[]>([]);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());
  const [failed, setFailed] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    let active = true;
    void fetchPainFlags(clientId).then((next) => {
      if (active) setLoaded({ key: loadKey, flags: next });
    });
    return () => {
      active = false;
    };
  }, [clientId, loadKey]);

  const weekFlags = (flags ?? []).filter(
    (f) => f.localDate >= digest.weekStart && f.localDate <= digest.weekEnd,
  );
  // While loading or on error, never flash "All caught up" — show the week range only.
  const subtitle =
    flags === undefined || flags === null
      ? range
      : t("subtitleWithRange", {
          summary:
            weekFlags.length > 0
              ? t("carePageSubtitleOpen", { count: weekFlags.length })
              : t("carePageSubtitleClear"),
          range,
        });

  const day = (localDate: string) =>
    format.dateTime(utcDate(localDate), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });

  /** `kept`: false when the client removed the note meanwhile. */
  function moveToReviewed(flag: PainFlag, kept = true) {
    setLoaded((prev) => {
      if (!prev || !prev.flags) return prev;
      const nextFlags = prev.flags.filter((item) => item.id !== flag.id);
      const remaining = nextFlags.filter(
        (f) => f.localDate >= digest.weekStart && f.localDate <= digest.weekEnd,
      ).length;
      setStatusMessage(t("careReviewedStatus", { count: remaining }));
      return { ...prev, flags: nextFlags };
    });
    if (kept) setReviewed((prev) => [flag, ...prev.filter((item) => item.id !== flag.id)]);
  }

  // Answering a flag reviews it too.
  const { openFor, sheet } = useNoteReply({
    clientId,
    finalFocus: headingRef,
    onReplied: (noteId, _reply, done) => {
      const flag = flags?.find((item) => item.id === noteId);
      if (done) {
        if (flag) moveToReviewed(flag);
        return;
      }
      // Taking the reply back opened it again.
      setReviewed((prev) => prev.filter((item) => item.id !== noteId));
      setStatusMessage("");
      setLoadAttempt((n) => n + 1);
    },
  });

  async function markReviewed(flag: PainFlag) {
    setBusyIds((prev) => new Set([...prev, flag.id]));
    setFailed(false);
    try {
      const res = await api.clients[":clientId"].notes[":noteId"].acknowledge.$post({
        param: { clientId, noteId: flag.id },
      });
      if (!res.ok && res.status !== 404) throw new Error("acknowledge_failed");
      moveToReviewed(flag, res.ok);
      // Move keyboard focus safely back to the page heading since the clicked button is removed.
      headingRef.current?.focus();
    } catch {
      setFailed(true);
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(flag.id);
        return next;
      });
    }
  }

  return (
    <>
      <DetailHeader
        title={t("carePageTitle")}
        subtitle={subtitle}
        backHref={backHref}
        headingRef={headingRef}
      />

      <p aria-live="polite" className="text-muted-foreground text-sm empty:hidden">
        {statusMessage}
      </p>

      {flags === undefined && <LoadingState rows={2} />}

      {flags === null && (
        <ErrorState
          title={tp("loadFailedTitle")}
          description={tp("loadFailedBody")}
          onRetry={() => setLoadAttempt((n) => n + 1)}
        />
      )}

      {flags !== undefined && flags !== null && (
        <div className="flex flex-col gap-5">
          {failed && <ErrorNotice>{t("careReviewFailed")}</ErrorNotice>}

          {weekFlags.length === 0 && reviewed.length === 0 && (
            <div className="summary-card flex flex-col items-center gap-2 p-8 text-center">
              <div className="bg-success/15 text-success flex size-11 items-center justify-center rounded-full">
                <Heart className="size-5" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold">{t("careEmptyTitle")}</h2>
              <p className="text-muted-foreground max-w-sm text-base md:text-sm">
                {digest.painFlags.total > 0
                  ? t("careHistoricalSummary", { count: digest.painFlags.total })
                  : t("careEmptyBody")}
              </p>
            </div>
          )}

          {weekFlags.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-muted-foreground text-sm font-semibold">
                {t("careOpenHeading")}
              </h2>
              <ul className="flex flex-col gap-3">
                {weekFlags.map((flag) => (
                  <li key={flag.id} className="summary-card  flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="bg-danger/15 text-danger rounded-full px-2.5 py-0.5 text-sm font-semibold">
                          {t("careOpenPill")}
                        </span>
                        <span className="text-base font-semibold md:text-sm">
                          {flag.wholeWorkout
                            ? tp("wholeWorkout")
                            : (flag.subjectName ?? tp("anExercise"))}
                        </span>
                      </div>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        {t("sessionDateMeta", {
                          session: flag.sessionTitle ?? tp("untitled"),
                          date: day(flag.localDate),
                        })}
                      </span>
                    </div>
                    <p className="text-base leading-relaxed break-words whitespace-pre-line md:text-sm">
                      {flag.body}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {!self && (
                        <Button
                          type="button"
                          className="h-11 rounded-full px-5 text-sm font-semibold lg:h-10"
                          onClick={() =>
                            openFor({ id: flag.id, kind: "pain", body: flag.body, reply: null })
                          }
                        >
                          {tp("reply")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        className="bg-surface-raised h-11 rounded-full px-4 text-sm font-semibold lg:h-10"
                        focusableWhenDisabled
                        disabled={busyIds.has(flag.id)}
                        onClick={() => void markReviewed(flag)}
                      >
                        <Check className="size-4" aria-hidden="true" />
                        {busyIds.has(flag.id) ? t("careSaving") : t("careMarkReviewed")}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {reviewed.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-muted-foreground text-sm font-semibold">
                {t("careReviewedHeading")}
              </h2>
              <ul className="flex flex-col gap-3">
                {reviewed.map((flag) => (
                  <li
                    key={flag.id}
                    className="bg-surface-raised/60 flex flex-col gap-2 rounded-[1.625rem] p-4.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="bg-success/15 text-success inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
                          <Check className="size-3.5" aria-hidden="true" />
                          {t("careReviewedPill")}
                        </span>
                        <span className="text-base font-semibold md:text-sm">
                          {flag.wholeWorkout
                            ? tp("wholeWorkout")
                            : (flag.subjectName ?? tp("anExercise"))}
                        </span>
                      </div>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        {t("sessionDateMeta", {
                          session: flag.sessionTitle ?? tp("untitled"),
                          date: day(flag.localDate),
                        })}
                      </span>
                    </div>
                    <p className="text-muted-foreground text-base leading-relaxed break-words whitespace-pre-line md:text-sm">
                      {flag.body}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {sheet}
    </>
  );
}

function ReadinessDetail({
  range,
  backHref,
  digest,
}: {
  range: string;
  backHref: string;
  digest: Digest;
}) {
  const t = useTranslations("Digest");
  const format = useFormatter();
  const { readiness, previousReadiness } = digest;
  const subtitle = t("subtitleWithRange", {
    summary: t("readinessPageSubtitle", { checks: readiness.checks }),
    range,
  });

  const formatDelta = (delta: number) =>
    format.number(delta, {
      signDisplay: "exceptZero",
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });

  const energyDiff =
    readiness.energy !== null && previousReadiness.energy !== null
      ? readiness.energy - previousReadiness.energy
      : null;
  const sorenessDiff =
    readiness.soreness !== null && previousReadiness.soreness !== null
      ? readiness.soreness - previousReadiness.soreness
      : null;

  return (
    <>
      <DetailHeader title={t("readinessPageTitle")} subtitle={subtitle} backHref={backHref} />

      {readiness.checks === 0 ? (
        <div className="summary-card p-6 text-center">
          <p className="text-muted-foreground text-base md:text-sm">{t("noReadiness")}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Energy Card */}
            <article className="summary-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-sm font-semibold">
                  {t("energyAvgTitle")}
                </span>
                {energyDiff !== null && (
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                      energyDiff >= 0 ? "bg-success/15 text-success" : "bg-warning/15 text-warning",
                    )}
                  >
                    {t("vsLastWeek", { delta: formatDelta(energyDiff) })}
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums">
                  {readiness.energy !== null
                    ? format.number(readiness.energy, { maximumFractionDigits: 1 })
                    : t("noCheckInsShort")}
                </span>
                {readiness.energy !== null && (
                  <span className="text-muted-foreground text-sm tabular-nums">
                    {previousReadiness.energy !== null
                      ? t("outOfFiveLastWeek", {
                          value: format.number(previousReadiness.energy, {
                            maximumFractionDigits: 1,
                          }),
                        })
                      : t("outOfFive")}
                  </span>
                )}
              </div>
              {readiness.energy !== null && (
                <div className="mt-3 grid grid-cols-5 gap-1.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <span
                      key={step}
                      className={cn(
                        "h-2.5 rounded-full",
                        step <= Math.round(readiness.energy ?? 0)
                          ? "bg-primary"
                          : "bg-surface-raised",
                      )}
                    />
                  ))}
                </div>
              )}
            </article>

            {/* Soreness Card */}
            <article className="summary-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-muted-foreground text-sm font-semibold">
                  {t("sorenessAvgTitle")}
                </span>
                {sorenessDiff !== null && (
                  <span
                    className={cn(
                      "rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums",
                      sorenessDiff <= 0
                        ? "bg-success/15 text-success"
                        : "bg-warning/15 text-warning",
                    )}
                  >
                    {t("vsLastWeek", { delta: formatDelta(sorenessDiff) })}
                  </span>
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-3xl font-bold tabular-nums">
                  {readiness.soreness !== null
                    ? format.number(readiness.soreness, { maximumFractionDigits: 1 })
                    : t("noCheckInsShort")}
                </span>
                {readiness.soreness !== null && (
                  <span className="text-muted-foreground text-sm tabular-nums">
                    {previousReadiness.soreness !== null
                      ? t("outOfFiveLastWeek", {
                          value: format.number(previousReadiness.soreness, {
                            maximumFractionDigits: 1,
                          }),
                        })
                      : t("outOfFive")}
                  </span>
                )}
              </div>
              {readiness.soreness !== null && (
                <div className="mt-3 grid grid-cols-5 gap-1.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((step) => (
                    <span
                      key={step}
                      className={cn(
                        "h-2.5 rounded-full",
                        step <= Math.round(readiness.soreness ?? 0)
                          ? "bg-set-working"
                          : "bg-surface-raised",
                      )}
                    />
                  ))}
                </div>
              )}
            </article>
          </div>
          <p className="text-muted-foreground text-sm">{t("readinessScale")}</p>
        </div>
      )}

      {/* Fuel Consistency Card (honest 7-slot meter: API returns count 0–7, not specific weekdays) */}
      <article className="summary-card flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">{t("fuelConsistencyTitle")}</h2>
            <p className="text-muted-foreground mt-0.5 text-base md:text-sm">
              {t("fuelConsistencySubtitle")}
            </p>
          </div>
          <span className="text-success text-xl font-bold tabular-nums">
            {t("ofDays", { days: digest.foodLogDays })}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => {
            const filled = i < digest.foodLogDays;
            return (
              <div
                key={i}
                className={cn(
                  "flex items-center justify-center rounded-xl py-3",
                  filled ? "bg-success/15" : "bg-surface-raised",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full",
                    filled
                      ? "bg-success text-primary-foreground"
                      : "border-border border border-dashed",
                  )}
                >
                  {filled && <Check className="size-3.5 stroke-[2.5]" />}
                </span>
              </div>
            );
          })}
        </div>
      </article>
    </>
  );
}
