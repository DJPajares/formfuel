"use client";

import {
  byNeed,
  type ClientNeed,
  clientNeed,
  initialsOf,
  toLocalDateString,
  weekOf,
} from "@formfuel/shared";
import { ChevronRight, Users } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { ClientDashboardPage } from "@/components/client-pages";
import { clientPageHref, dashboardHref } from "@/components/client-workspace";
import { EmptyState } from "@/components/empty-state";
import { InviteClient } from "@/components/invite-client";
import { isSolo, useMe } from "@/components/me-provider";
import { ErrorState, LoadingState } from "@/components/states";
import { Ring, RingNumber, type Tone } from "@/components/summary";
import { buttonVariants } from "@/components/ui/button";
import { fetchDigest, utcDate } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { useDayWord } from "@/lib/day-word";
import { SPRING_GENTLE } from "@/lib/motion";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

interface Client {
  clientId: string;
  name: string | null;
  since: string;
}

interface Activity {
  clientId: string;
  hasPlan: boolean;
  /** Its last planned date; null without a calendar. */
  calendar: { lastDate: string | null } | null;
  week: { completed: number; target: number | null };
  lastSessionDate: string | null;
  foodLogDays: number;
  openPainFlags: number;
}

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; clients: Client[] };

/** Moves focus to what replaced the control the user just pressed. */
const focusOnMount = (element: HTMLElement | null) => element?.focus();

async function fetchClients(): Promise<Load> {
  try {
    const res = await api.coach.clients.$get();
    return res.ok ? { kind: "ready", clients: await res.json() } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** This week's activity for each client, plus the coach's own solo week when coaching themselves. */
async function fetchActivity(selfId: string | null): Promise<Map<string, Activity> | null> {
  const today = toLocalDateString();
  const [clientsRes, selfDigest] = await Promise.all([
    api.coach.clients.activity.$get({ query: { date: today } }).catch(() => null),
    selfId ? fetchDigest(selfId, weekOf(today).start) : Promise.resolve(null),
  ]);

  // Without the clients' own rows nobody can be called on track.
  if (!clientsRes?.ok) return null;
  const map = new Map<string, Activity>();
  const rows: Activity[] = await clientsRes.json();
  for (const row of rows) map.set(row.clientId, row);
  if (selfId && selfDigest) {
    const completedWorkouts = selfDigest.workouts.filter((w) => w.completed);
    let lastSessionDate = completedWorkouts.at(-1)?.localDate ?? null;
    // Current-week digest only contains Mon–Sun sessions; fall back to all-time latest session
    // so Monday morning doesn't show "No workouts yet" for a solo coach who trained earlier.
    if (!lastSessionDate) {
      const sessionsRes = await api.clients[":clientId"].sessions
        .$get({ param: { clientId: selfId }, query: {} })
        .catch(() => null);
      if (sessionsRes?.ok) {
        const { sessions } = await sessionsRes.json();
        lastSessionDate = sessions[0]?.localDate ?? null;
      }
    }
    map.set(selfId, {
      clientId: selfId,
      // Your own entry is never in "need you", so this isn't asked for.
      hasPlan: true,
      calendar: null,
      week: { completed: selfDigest.completed, target: selfDigest.target },
      lastSessionDate,
      foodLogDays: selfDigest.foodLogDays,
      openPainFlags: selfDigest.painFlags.open,
    });
  }
  return map;
}

/**
 * Coach's Clients page: the week across every client, who needs the coach and why, then everyone
 * else. A selected client (`?client=`) takes the page's place, and from xl sits beside the list.
 */
export function CoachClients() {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const dayWord = useDayWord();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("client");
  const { state: meState } = useMe();
  // Solo mode (PRD §19): the user's own entry, always shown first as a full client card.
  const selfId = meState.kind === "ready" && isSolo(meState.me) ? meState.me.id : null;
  const selfDisplayName = meState.kind === "ready" ? meState.me.displayName : null;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  // Set by the coaching page after ending coaching, so the roster can say so.
  const ended = searchParams.get("ended") === "1";
  const [activity, setActivity] = useState<Map<string, Activity>>(new Map());

  const activeSelfIdRef = useRef(selfId);
  const inFlightRef = useRef(false);
  useLayoutEffect(() => {
    activeSelfIdRef.current = selfId;
  });

  // Both at once, so cards don't shift when activity arrives.
  const fetchBoth = useCallback(
    async (silent = false) => {
      const requestSelfId = selfId;
      inFlightRef.current = true;
      try {
        const [clients, rows] = await Promise.all([fetchClients(), fetchActivity(requestSelfId)]);
        if (activeSelfIdRef.current !== requestSelfId) return;
        if (silent) {
          if (rows) setActivity(rows);
          if (clients.kind === "ready") setLoad(clients);
        } else {
          setActivity(rows ?? new Map());
          setLoad(clients);
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [selfId],
  );

  useEffect(() => {
    let active = true;
    inFlightRef.current = true;
    void Promise.all([fetchClients(), fetchActivity(selfId)])
      .then(([clients, rows]) => {
        if (!active) return;
        setActivity(rows ?? new Map());
        setLoad(clients);
      })
      .finally(() => {
        inFlightRef.current = false;
      });
    return () => {
      active = false;
    };
  }, [selfId]);

  // Silently refresh when returning via bfcache or foregrounding the app, keeping existing data on error.
  useRevalidateOnReturn(() => {
    if (!inFlightRef.current) void fetchBoth(true);
  }, load.kind === "ready");

  // Back from a client: what happened there may have moved them.
  const previousId = useRef(selectedId);
  useEffect(() => {
    if (previousId.current && !selectedId) void fetchBoth(true);
    previousId.current = selectedId;
  }, [selectedId, fetchBoth]);

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    await fetchBoth(false);
  }, [fetchBoth]);

  const today = toLocalDateString();
  const clients = load.kind === "ready" ? load.clients : [];
  const loaded = activity.size > 0;
  // Your own week isn't in the clients' total.
  const rows = clients.flatMap((client) => activity.get(client.clientId) ?? []);
  const done = rows.reduce((sum, row) => sum + row.week.completed, 0);
  const target = rows.reduce((sum, row) => sum + (row.week.target ?? 0), 0);
  const hitTarget = ({ week }: Activity) => week.target !== null && week.completed >= week.target;

  const entries = clients.map((client) => {
    const row = activity.get(client.clientId);
    return {
      id: client.clientId,
      name: client.name || t("unnamed"),
      row,
      need: row
        ? clientNeed({ ...row, since: toLocalDateString(new Date(client.since)) }, today)
        : null,
    };
  });
  const needed = entries
    .flatMap((entry) => (entry.need ? [{ ...entry, need: entry.need }] : []))
    .toSorted((a, b) => byNeed(a.need, b.need));
  const steady = entries.filter((entry) => !entry.need);

  const trained = (row: Activity) =>
    row.lastSessionDate
      ? t("trained", { day: dayWord(row.lastSessionDate, today) })
      : t("activityNever");
  const needLine = (need: ClientNeed) => {
    if (need.kind === "pain") return t("needPain", { count: need.count });
    if (need.kind === "noPlan") return t("needPlan");
    if (need.kind === "idle")
      return need.days === null ? t("activityNever") : t("needIdle", { days: need.days });
    if (need.lastDate === null) return t("needWorkouts");
    return t(need.kind === "ended" ? "needEnded" : "needEnding", {
      date: format.dateTime(utcDate(need.lastDate), {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
    });
  };
  /** The page that settles it; none for a client who only has to train. */
  const needAction = (need: ClientNeed, id: string, name: string) => {
    if (need.kind === "pain")
      return {
        href: clientPageHref(id, "history"),
        text: t("review"),
        label: t("reviewLabel", { name }),
      };
    if (need.kind === "idle") return undefined;
    const plan = clientPageHref(id, "plan");
    return need.kind === "noPlan" || need.lastDate === null
      ? { href: plan, text: t("addPlan"), label: t("addPlanLabel", { name }) }
      : { href: `${plan}?repeat=1`, text: t("repeat"), label: t("repeatLabel", { name }) };
  };

  const roster = (
    <div className="@container flex w-full flex-col gap-3">
      <PageHeader
        title={t("title")}
        // Beside a client, whose name is then the page's heading.
        level={selectedId ? "h2" : "h1"}
        actions={<InviteClient compact />}
      />

      {/* Announced, and focused so keyboard users land on it after ending coaching. */}
      <p
        ref={ended ? focusOnMount : undefined}
        tabIndex={-1}
        className="text-muted-foreground px-1 text-sm outline-none empty:hidden"
        aria-live="polite"
      >
        {ended ? t("ended") : ""}
      </p>

      {load.kind === "loading" && <LoadingState rows={3} />}
      {load.kind === "failed" && (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailed")}
          onRetry={() => void refresh()}
        />
      )}

      {/* Everyone's week together */}
      {load.kind === "ready" && rows.length > 0 && (
        <section aria-labelledby="roster-week" className="summary-card flex items-center gap-5">
          <Ring
            value={target > 0 ? done / target : done > 0 ? 1 : 0}
            tone={target > 0 && done >= target ? "success" : "primary"}
          >
            <RingNumber
              value={format.number(done)}
              label={target > 0 ? t("ofTarget", { target }) : t("doneLabel")}
            />
          </Ring>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <h2 id="roster-week" className="text-lg leading-snug font-semibold tracking-tight">
              {t("rosterHeading")}
            </h2>
            <dl className="grid max-w-md grid-cols-2 gap-2">
              <Stat
                value={format.number(rows.length)}
                label={t("statClients", { count: rows.length })}
              />
              <Stat value={format.number(rows.filter(hitTarget).length)} label={t("statHit")} />
            </dl>
          </div>
        </section>
      )}

      {load.kind === "ready" && clients.length === 0 && !selfId && (
        <EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />
      )}

      <nav aria-label={t("listLabel")} className="flex flex-col gap-3 empty:hidden">
        {/* Solo mode: your own week, always first */}
        {load.kind === "ready" && selfId && (
          <ClientRow
            id={selfId}
            name={selfDisplayName?.trim() || t("you")}
            row={activity.get(selfId)}
            line={loaded && activity.has(selfId) ? trained(activity.get(selfId)!) : t("youHint")}
            badge={selfDisplayName?.trim() ? t("you") : undefined}
            selected={selectedId === selfId}
          />
        )}

        {needed.length > 0 && (
          <section aria-labelledby="roster-need" className="mt-3 flex flex-col gap-2.5">
            <h2 id="roster-need" className="px-1 text-lg font-semibold tracking-tight">
              {t("needHeading", { count: needed.length })}
            </h2>
            <ul className="grid grid-cols-1 gap-2 @3xl:grid-cols-2 @3xl:gap-3">
              {needed.map(({ id, name, row, need }) => (
                <li key={id}>
                  <ClientRow
                    id={id}
                    name={name}
                    row={row}
                    line={needLine(need)}
                    tone={need.kind === "pain" ? "danger" : "warning"}
                    action={needAction(need, id, name)}
                    selected={selectedId === id}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        {load.kind === "ready" && steady.length > 0 && (
          <section aria-labelledby="roster-steady" className="mt-3 flex flex-col gap-2.5">
            <h2 id="roster-steady" className="px-1 text-lg font-semibold tracking-tight">
              {loaded ? t("steadyHeading", { count: steady.length }) : t("listLabel")}
            </h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.75rem,1fr))] gap-3 @2xl:grid-cols-3 @5xl:grid-cols-4">
              {steady.map(({ id, name, row }) => (
                <li key={id}>
                  <ClientCard
                    id={id}
                    name={name}
                    row={row}
                    line={row ? trained(row) : ""}
                    hit={row ? hitTarget(row) : false}
                    selected={selectedId === id}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </nav>
    </div>
  );

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className={cn(
        "w-full",
        selectedId && "xl:grid xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] xl:items-start xl:gap-8",
      )}
    >
      <div className={cn(selectedId && "hidden xl:block")}>{roster}</div>
      {selectedId && (
        <ClientDashboardPage
          key={selectedId}
          clientId={selectedId}
          onReviewed={() => void fetchBoth(true)}
        />
      )}
    </m.div>
  );
}

const dashboardLink =
  "outline-none after:absolute after:inset-0 after:rounded-[1.625rem] focus-visible:after:ring-3 focus-visible:after:ring-ring";
/** The client shown beside the list. */
const selectedCard = "ring-primary ring-2 ring-inset";

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="text-2xl leading-tight font-bold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}

/** A client's initials inside the ring of their week. */
function ClientRing({ name, row, tone }: { name: string; row?: Activity; tone: Tone }) {
  const t = useTranslations("Clients");
  const { completed = 0, target = null } = row?.week ?? {};
  return (
    <Ring
      value={target ? completed / target : completed > 0 ? 1 : 0}
      size={60}
      stroke={6}
      tone={tone}
    >
      <span aria-hidden="true" className="text-base font-semibold">
        {initialsOf(name)}
      </span>
      {row && (
        <span className="sr-only">
          {target !== null
            ? t("activityWeek", { completed, target })
            : t("activityWeekNoTarget", { completed })}
        </span>
      )}
    </Ring>
  );
}

/** One client as a line: what they need, and the page that settles it. */
function ClientRow({
  id,
  name,
  row,
  line,
  tone,
  badge,
  action,
  selected,
}: {
  id: string;
  name: string;
  row?: Activity;
  line: string;
  /** Set when the client needs the coach. */
  tone?: "danger" | "warning";
  badge?: string;
  action?: { href: string; text: string; label: string };
  selected: boolean;
}) {
  return (
    <div
      className={cn(
        "summary-card relative flex h-full items-center gap-3.5 p-3.5",
        selected && selectedCard,
      )}
    >
      <ClientRing name={name} row={row} tone={tone ?? "primary"} />
      <div className="min-w-0 flex-1">
        <h3 className="flex items-center gap-2 text-lg leading-snug font-semibold">
          <Link
            href={dashboardHref(id)}
            aria-current={selected ? "page" : undefined}
            className={cn("line-clamp-2 wrap-break-word", dashboardLink)}
          >
            {name}
          </Link>
          {badge && (
            <span className="bg-primary/15 text-primary shrink-0 rounded-full px-2 py-0.5 text-sm">
              {badge}
            </span>
          )}
        </h3>
        <p
          className={cn(
            "text-base leading-snug",
            tone === "danger"
              ? "text-danger"
              : tone === "warning"
                ? "text-warning"
                : "text-muted-foreground",
          )}
        >
          {line}
        </p>
      </div>
      {action ? (
        <Link
          href={action.href}
          aria-label={action.label}
          className={buttonVariants({
            variant: "secondary",
            className: "relative z-10 h-11 rounded-full px-4 text-base font-semibold",
          })}
        >
          {action.text}
        </Link>
      ) : (
        <ChevronRight className="text-muted-foreground mr-1 size-5 shrink-0" aria-hidden="true" />
      )}
    </div>
  );
}

/** One client on track, as a small card: their week, when they last trained, and food days. */
function ClientCard({
  id,
  name,
  row,
  line,
  hit,
  selected,
}: {
  id: string;
  name: string;
  row?: Activity;
  line: string;
  hit: boolean;
  selected: boolean;
}) {
  const t = useTranslations("Clients");
  const format = useFormatter();
  return (
    <div className={cn("summary-card relative h-full p-4", selected && selectedCard)}>
      <div className="flex items-center justify-between gap-2">
        <ClientRing name={name} row={row} tone={hit ? "success" : "primary"} />
        {row && (
          <span aria-hidden="true" className="text-right tabular-nums">
            <span className="block text-2xl leading-tight font-bold tracking-tight">
              {row.week.target !== null
                ? t("ringFraction", { done: row.week.completed, target: row.week.target })
                : format.number(row.week.completed)}
            </span>
            <span className={cn("text-sm", hit ? "text-success" : "text-muted-foreground")}>
              {t(hit ? "statusTargetHit" : "workoutsUnit")}
            </span>
          </span>
        )}
      </div>
      <h3 className="mt-3 text-lg leading-snug font-semibold">
        <Link
          href={dashboardHref(id)}
          aria-current={selected ? "page" : undefined}
          className={cn("block truncate", dashboardLink)}
        >
          {name}
        </Link>
      </h3>
      <p className="text-muted-foreground text-base leading-snug">{line}</p>
      {row && (
        <>
          <div aria-hidden="true" className="mt-3 mb-1.5 flex gap-1">
            {Array.from({ length: 7 }, (_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2 flex-1 rounded-full",
                  i < row.foodLogDays ? "bg-success" : "bg-surface-raised",
                )}
              />
            ))}
          </div>
          <p className="text-muted-foreground text-sm">
            {t("foodDays", { days: row.foodLogDays })}
          </p>
        </>
      )}
    </div>
  );
}
