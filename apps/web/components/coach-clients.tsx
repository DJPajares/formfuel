"use client";

import { toLocalDateString, weekOf } from "@formfuel/shared";
import { ArrowRight, Heart, Sparkles, Users } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ClientDashboardPage } from "@/components/client-pages";
import { EmptyState } from "@/components/empty-state";
import { InviteClient } from "@/components/invite-client";
import { isSolo, useMe } from "@/components/me-provider";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { fetchDigest } from "@/components/weekly-digest-data";
import { api } from "@/lib/api";
import { SPRING_GENTLE, SPRING_RING } from "@/lib/motion";
import { useRevalidateOnReturn } from "@/lib/use-revalidate";
import { cn } from "@/lib/utils";

interface Client {
  clientId: string;
  name: string | null;
  since: string;
}

interface Activity {
  clientId: string;
  week: { completed: number; target: number | null };
  lastSessionDate: string | null;
  foodLogDays: number;
  openPainFlags: number;
}

interface RosterCardEntry {
  id: string;
  name: string;
  subtitle: string;
  avatarText: string;
  isSelf: boolean;
}

type Load = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; clients: Client[] };
type RosterFilter = "all" | "care" | "hit";

const CLIENTS_PATH = "/coach/clients";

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
async function fetchActivity(
  selfId: string | null,
): Promise<{ ok: boolean; map: Map<string, Activity> }> {
  const today = toLocalDateString();
  const [clientsRes, selfDigest] = await Promise.all([
    api.coach.clients.activity.$get({ query: { date: today } }).catch(() => null),
    selfId ? fetchDigest(selfId, weekOf(today).start) : Promise.resolve(null),
  ]);

  const map = new Map<string, Activity>();
  let ok = false;
  if (clientsRes?.ok) {
    ok = true;
    const rows: Activity[] = await clientsRes.json();
    for (const row of rows) map.set(row.clientId, row);
  }
  if (selfId && selfDigest) {
    ok = true;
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
      week: { completed: selfDigest.completed, target: selfDigest.target },
      lastSessionDate,
      foodLogDays: selfDigest.foodLogDays,
      openPainFlags: selfDigest.painFlags.open,
    });
  }
  return { ok, map };
}

/** A calendar date as the client recorded it, never shifted by a time zone. */
const utcDate = (localDate: string) => new Date(`${localDate}T00:00:00Z`);

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

function ProgressRing({
  done,
  target,
  size,
  tone,
  srLabel,
}: {
  done: number;
  target: number | null;
  size: "lg" | "sm";
  tone: "primary" | "success" | "danger";
  srLabel: string;
}) {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const reducedMotion = useReducedMotion();
  const r = size === "lg" ? 30 : 21;
  const box = size === "lg" ? 72 : 52;
  const stroke = size === "lg" ? 6 : 5;
  const circ = 2 * Math.PI * r;
  const pct = target && target > 0 ? Math.min(1, done / target) : done > 0 ? 1 : 0;
  const offset = circ * (1 - pct);
  const strokeVar =
    tone === "success" ? "var(--success)" : tone === "danger" ? "var(--danger)" : "var(--primary)";

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: box, height: box }}
    >
      <svg
        className="-rotate-90"
        width={box}
        height={box}
        viewBox={`0 0 ${box} ${box}`}
        aria-hidden="true"
      >
        <circle
          cx={box / 2}
          cy={box / 2}
          r={r}
          fill="none"
          stroke="var(--surface-raised)"
          strokeWidth={stroke}
        />
        <m.circle
          cx={box / 2}
          cy={box / 2}
          r={r}
          fill="none"
          stroke={strokeVar}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={reducedMotion !== false ? false : { strokeDashoffset: circ }}
          animate={{ strokeDashoffset: offset }}
          transition={reducedMotion !== false ? { duration: 0 } : SPRING_RING}
        />
      </svg>
      <span aria-hidden="true" className="absolute text-sm font-bold tabular-nums">
        {target !== null ? t("ringFraction", { done, target }) : format.number(done)}
      </span>
      <span className="sr-only">{srLabel}</span>
    </div>
  );
}

/**
 * Coach's Clients root page ("Your Roster") and focused client workspace:
 * - Root view: calm Roster Pulse Hero, simple filter chips (All / Needs care / Target hit),
 *   and human-centered Client Cards (with solo "You" rendered as the same card, always on top).
 * - Selected client view: that client's dashboard (see client-dashboard.tsx).
 */
export function CoachClients() {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("client");
  const { state: meState } = useMe();
  // Solo mode (PRD §19): the user's own entry, always shown first as a full client card.
  const selfId = meState.kind === "ready" && isSolo(meState.me) ? meState.me.id : null;
  const selfDisplayName = meState.kind === "ready" ? meState.me.displayName : null;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  // Set by the coaching page after ending coaching, so the roster can say so.
  const ended = searchParams.get("ended") === "1";
  const [filter, setFilter] = useState<RosterFilter>("all");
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
          if (rows.ok) setActivity(rows.map);
          if (clients.kind === "ready") setLoad(clients);
        } else {
          setActivity(rows.map);
          setLoad(clients);
        }
      } finally {
        inFlightRef.current = false;
      }
    },
    [selfId],
  );

  useEffect(() => {
    // A selected client's dashboard loads its own data.
    if (selectedId) return;
    let active = true;
    inFlightRef.current = true;
    void Promise.all([fetchClients(), fetchActivity(selfId)])
      .then(([clients, rows]) => {
        if (!active) return;
        setActivity(rows.map);
        setLoad(clients);
      })
      .finally(() => {
        inFlightRef.current = false;
      });
    return () => {
      active = false;
    };
  }, [selectedId, selfId]);

  // Silently refresh when returning via bfcache or foregrounding the app, keeping existing data on error.
  useRevalidateOnReturn(
    () => {
      if (!selectedId && !inFlightRef.current) void fetchBoth(true);
    },
    !selectedId && load.kind === "ready",
  );

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    await fetchBoth(false);
  }, [fetchBoth]);

  const nameOf = (client: Client) => client.name || t("unnamed");
  const sinceOf = (client: Client) =>
    t("since", { date: format.dateTime(new Date(client.since), { dateStyle: "medium" }) });

  // A client's dashboard when one is selected via ?client=<id> (PRD §13).
  if (selectedId) return <ClientDashboardPage key={selectedId} clientId={selectedId} />;

  // Root Roster Pulse view
  const clients = load.kind === "ready" ? load.clients : [];
  const rosterIds = [...(selfId ? [selfId] : []), ...clients.map((c) => c.clientId)];
  let totalDone = 0;
  let totalTarget = 0;
  let hasAnyTarget = false;
  let hitCount = 0;
  let careCount = 0;
  let totalCareNotes = 0;

  for (const id of rosterIds) {
    const row = activity.get(id);
    if (!row) continue;
    totalDone += row.week.completed;
    if (row.week.target !== null) {
      totalTarget += row.week.target;
      hasAnyTarget = true;
      if (row.week.completed >= row.week.target) hitCount++;
    }
    if (row.openPainFlags > 0) {
      careCount++;
      totalCareNotes += row.openPainFlags;
    }
  }

  const selfHasName = Boolean(selfDisplayName?.trim());
  const selfEntry: RosterCardEntry | null = selfId
    ? {
        id: selfId,
        name: selfDisplayName?.trim() || t("you"),
        subtitle: t("youHint"),
        avatarText: initialsOf(selfDisplayName || t("you")),
        isSelf: true,
      }
    : null;

  const clientEntries: RosterCardEntry[] = clients.map((client) => {
    const name = nameOf(client);
    return {
      id: client.clientId,
      name,
      subtitle: sinceOf(client),
      avatarText: initialsOf(name),
      isSelf: false,
    };
  });

  // When coaching yourself, "You" is rendered as the exact same card and stays on top always.
  const allEntries: RosterCardEntry[] = [...(selfEntry ? [selfEntry] : []), ...clientEntries];
  const visibleEntries: RosterCardEntry[] = allEntries.filter((entry) => {
    const row = activity.get(entry.id);
    if (filter === "care") return (row?.openPainFlags ?? 0) > 0;
    if (filter === "hit") {
      return (
        row?.week.target !== null && row !== undefined && row.week.completed >= row.week.target
      );
    }
    return true;
  });

  const allTargetsHit = hasAnyTarget && totalTarget > 0 && totalDone >= totalTarget;

  return (
    <m.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_GENTLE}
      className="flex w-full flex-col gap-5"
    >
      {/* Roster Pulse Hero */}
      <section
        className={cn(
          "bg-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 md:p-6",
          allTargetsHit ? "digest-hero-celebrate" : "digest-hero-steady",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {rosterIds.length > 0 && activity.size > 0 && (
            <ProgressRing
              done={totalDone}
              target={hasAnyTarget ? totalTarget : null}
              size="lg"
              tone={allTargetsHit ? "success" : "primary"}
              srLabel={
                hasAnyTarget
                  ? t("rosterRingLabel", { done: totalDone, target: totalTarget })
                  : t("rosterRingLabelNoTarget", { done: totalDone })
              }
            />
          )}
          <div className="min-w-0 space-y-1">
            <span className="text-primary text-sm font-semibold tracking-wider uppercase">
              {t("rosterEyebrow")}
            </span>
            <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
            {load.kind === "ready" && rosterIds.length > 0 && activity.size > 0 && (
              <p className="text-muted-foreground text-base md:text-sm">
                {t("rosterSummary", {
                  clients: rosterIds.length,
                  hit: hitCount,
                  care: totalCareNotes,
                })}
              </p>
            )}
          </div>
        </div>

        <InviteClient className="w-full shrink-0 sm:w-auto" />
      </section>

      {/* Announced, and focused so keyboard users land on it after ending coaching. */}
      <p
        ref={ended ? focusOnMount : undefined}
        tabIndex={-1}
        className="text-muted-foreground text-sm outline-none empty:hidden"
        aria-live="polite"
      >
        {ended ? t("ended") : ""}
      </p>

      {/* Calm Filter Chips */}
      {clients.length > 0 && (
        <fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
          <legend className="sr-only">{t("filterLabel")}</legend>
          {(
            [
              { id: "all", label: t("filterAll", { count: rosterIds.length }) },
              { id: "care", label: t("filterCare", { count: careCount }) },
              { id: "hit", label: t("filterHit", { count: hitCount }) },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <Button
                key={chip.id}
                type="button"
                variant={active ? "default" : "outline"}
                aria-pressed={active}
                className="h-11 rounded-full px-4 text-sm font-semibold lg:h-10"
                onClick={() => setFilter(chip.id)}
              >
                {chip.label}
              </Button>
            );
          })}
        </fieldset>
      )}

      {/* States & Roster Grid */}
      {load.kind === "loading" && <LoadingState rows={3} />}

      {load.kind === "failed" && (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailed")}
          onRetry={() => void refresh()}
        />
      )}

      {load.kind === "ready" && visibleEntries.length === 0 && clients.length === 0 && (
        <EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />
      )}

      {load.kind === "ready" && visibleEntries.length > 0 && (
        <nav aria-label={t("listLabel")}>
          <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {visibleEntries.map((entry) => {
              const row = activity.get(entry.id);
              const done = row?.week.completed ?? 0;
              const target = row?.week.target ?? null;
              const openFlags = row?.openPainFlags ?? 0;
              const hit = target !== null && done >= target;
              const tone: "success" | "danger" | "primary" = hit
                ? "success"
                : openFlags > 0
                  ? "danger"
                  : "primary";

              const lastLabel = row?.lastSessionDate
                ? t("activityLast", {
                    date: format.dateTime(utcDate(row.lastSessionDate), {
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }),
                  })
                : t("activityNever");

              const ringSr =
                target !== null
                  ? t("activityWeek", { completed: done, target })
                  : t("activityWeekNoTarget", { completed: done });

              return (
                <li key={entry.id}>
                  <Link
                    href={`${CLIENTS_PATH}?client=${entry.id}`}
                    className={cn(
                      "bg-surface digest-tile focus-visible:ring-ring flex h-full flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2",
                      entry.isSelf && "border-primary/35",
                    )}
                  >
                    {/* Top: Avatar, Name, Mini Ring */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                            tone === "success" && "bg-success/15 text-success",
                            tone === "danger" && "bg-danger/15 text-danger",
                            tone === "primary" && "bg-primary/15 text-primary",
                          )}
                        >
                          {entry.avatarText}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-base font-semibold tracking-tight">
                              {entry.name}
                            </h2>
                            {entry.isSelf && selfHasName && (
                              <span className="bg-set-working/15 text-set-working shrink-0 rounded-full px-2 py-0.5 text-sm font-semibold">
                                {t("you")}
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground truncate text-sm">{entry.subtitle}</p>
                        </div>
                      </div>
                      {row && (
                        <ProgressRing
                          done={done}
                          target={target}
                          size="sm"
                          tone={tone}
                          srLabel={ringSr}
                        />
                      )}
                    </div>

                    {/* Middle: Calm Status Pills + Meta */}
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {openFlags > 0 && (
                          <span className="bg-danger/15 text-danger inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
                            <Heart className="size-3.5" aria-hidden="true" />
                            {t("statusCare", { count: openFlags })}
                          </span>
                        )}
                        {hit ? (
                          <span className="bg-success/15 text-success inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold">
                            <Sparkles className="size-3.5" aria-hidden="true" />
                            {t("statusTargetHit")}
                          </span>
                        ) : (
                          row &&
                          openFlags === 0 && (
                            <span className="bg-primary/15 text-primary inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-medium">
                              {t("statusInProgress")}
                            </span>
                          )
                        )}
                      </div>

                      {row && (
                        <p className="text-muted-foreground text-sm tabular-nums">
                          {t("cardMeta", { last: lastLabel, days: row.foodLogDays })}
                        </p>
                      )}
                    </div>

                    {/* Bottom: Mini Session Bar + Open Cue */}
                    <div className="flex items-center justify-between gap-3 border-t pt-3 text-sm">
                      <div
                        className="flex max-w-[120px] flex-1 items-center gap-1"
                        aria-hidden="true"
                      >
                        {target !== null &&
                          Array.from({ length: Math.min(target, 7) }, (_, i) => (
                            <span
                              key={i}
                              className={cn(
                                "h-1.5 flex-1 rounded-full",
                                i < done
                                  ? tone === "success"
                                    ? "bg-success"
                                    : tone === "danger"
                                      ? "bg-danger"
                                      : "bg-primary"
                                  : "bg-surface-raised",
                              )}
                            />
                          ))}
                      </div>
                      <span className="text-primary inline-flex items-center gap-1 font-semibold">
                        {t("openClient")}
                        <ArrowRight className="size-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {load.kind === "ready" &&
        allEntries.length > 0 &&
        visibleEntries.length === 0 &&
        filter !== "all" && (
          <div className="bg-surface flex flex-col items-center gap-3 rounded-2xl border p-6 text-center">
            <h2 className="text-base font-semibold">{t("filterEmptyTitle")}</h2>
            <p className="text-muted-foreground max-w-sm text-base md:text-sm">
              {t("filterEmptyBody")}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-full px-5 text-sm font-semibold lg:h-10"
              onClick={() => setFilter("all")}
            >
              {t("filterReset")}
            </Button>
          </div>
        )}
    </m.div>
  );
}
