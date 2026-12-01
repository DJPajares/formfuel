"use client";

import { type LoadUnit, toLocalDateString } from "@formfuel/shared";
import { ArrowLeft, ArrowRight, Heart, Sparkles, Users } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { ClientPlanAssignment } from "@/components/client-plan-assignment";
import { ClientSessions } from "@/components/client-sessions";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { InviteClient } from "@/components/invite-client";
import { isSolo, useMe } from "@/components/me-provider";
import { NutritionTargetForm } from "@/components/nutrition-target-form";
import { PainFlagsReview } from "@/components/pain-flags-review";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { WeeklyDigest } from "@/components/weekly-digest";
import { api } from "@/lib/api";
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

/** This week's activity for each client, by the coach's own week (PRD §13). Empty on failure:
 *  the list still works without it. */
async function fetchActivity(): Promise<Map<string, Activity>> {
  try {
    const res = await api.coach.clients.activity.$get({ query: { date: toLocalDateString() } });
    if (!res.ok) return new Map();
    const rows: Activity[] = await res.json();
    return new Map(rows.map((row) => [row.clientId, row]));
  } catch {
    return new Map();
  }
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
        <circle
          cx={box / 2}
          cy={box / 2}
          r={r}
          fill="none"
          stroke={strokeVar}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ.toFixed(1)}
          strokeDashoffset={offset.toFixed(1)}
          className="digest-ring-progress"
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
 *   and human-centered Client Cards.
 * - Selected client view: focused workspace with a clear Back to clients header and Weekly Pulse.
 */
export function CoachClients() {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const selectedId = useSearchParams().get("client");
  const { state: meState } = useMe();
  // Solo mode (PRD §19): the user's own entry, while they have no active coach.
  const selfId = meState.kind === "ready" && isSolo(meState.me) ? meState.me.id : null;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [ended, setEnded] = useState(false);
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [activity, setActivity] = useState<Map<string, Activity>>(new Map());
  // Null until the profile says which unit, so loads never show in the wrong one first.
  const unit: LoadUnit | null =
    meState.kind === "ready" ? meState.me.unitPreference : meState.kind === "loading" ? null : "kg";

  // Both at once, so cards don't shift when activity arrives.
  const fetchBoth = useCallback(async () => {
    const [clients, rows] = await Promise.all([fetchClients(), fetchActivity()]);
    setActivity(rows);
    setLoad(clients);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([fetchClients(), fetchActivity()]).then(([clients, rows]) => {
      if (!active) return;
      setActivity(rows);
      setLoad(clients);
    });
    return () => {
      active = false;
    };
  }, []);

  const refreshActivity = useCallback(async () => setActivity(await fetchActivity()), []);

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    await fetchBoth();
  }, [fetchBoth]);

  const nameOf = (client: Client) => client.name || t("unnamed");
  const sinceOf = (client: Client) =>
    t("since", { date: format.dateTime(new Date(client.since), { dateStyle: "medium" }) });

  // Focused client workspace when a client is selected via ?client=<id>
  if (selectedId) {
    if (selectedId === selfId) {
      return (
        <div className="mx-auto w-full max-w-4xl">
          <SelfDetail clientId={selfId} unit={unit} onAssigned={refreshActivity} />
        </div>
      );
    }

    if (load.kind === "loading") {
      return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
          <WorkspaceBackHeader title={t("title")} />
          <LoadingState rows={3} />
        </div>
      );
    }

    if (load.kind === "failed") {
      return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
          <WorkspaceBackHeader title={t("unnamed")} />
          <ErrorState
            title={t("loadFailedTitle")}
            description={t("loadFailed")}
            onRetry={() => void refresh()}
          />
        </div>
      );
    }

    const selected = load.clients.find((client) => client.clientId === selectedId) ?? null;
    if (!selected) {
      return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
          <WorkspaceBackHeader title={t("unnamed")} />
          <p className="text-muted-foreground text-base md:text-sm">{t("notFound")}</p>
        </div>
      );
    }

    return (
      <div className="mx-auto w-full max-w-4xl">
        <ClientDetail
          key={selected.clientId}
          name={nameOf(selected)}
          since={sinceOf(selected)}
          clientId={selected.clientId}
          unit={unit}
          onAssigned={refreshActivity}
          onEnded={async () => {
            setEnded(true);
            await refresh();
          }}
        />
      </div>
    );
  }

  // Root Roster Pulse view
  const clients = load.kind === "ready" ? load.clients : [];
  let totalDone = 0;
  let totalTarget = 0;
  let hasAnyTarget = false;
  let hitCount = 0;
  let careCount = 0;
  let totalCareNotes = 0;

  for (const c of clients) {
    const row = activity.get(c.clientId);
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

  const visibleClients = clients.filter((c) => {
    const row = activity.get(c.clientId);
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
      transition={{ type: "spring", stiffness: 380, damping: 32 }}
      className="flex max-w-5xl flex-col gap-5"
    >
      {/* Roster Pulse Hero */}
      <section
        className={cn(
          "bg-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 md:p-6",
          allTargetsHit ? "digest-hero-celebrate" : "digest-hero-steady",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {clients.length > 0 && activity.size > 0 && (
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
            {load.kind === "ready" && clients.length > 0 && activity.size > 0 && (
              <p className="text-muted-foreground text-base md:text-sm">
                {t("rosterSummary", {
                  clients: clients.length,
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

      {/* Calm Filter Chips + Solo Mode Pill */}
      {(clients.length > 0 || selfId) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {clients.length > 0 && (
            <fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
              <legend className="sr-only">{t("filterLabel")}</legend>
              {(
                [
                  { id: "all", label: t("filterAll", { count: clients.length }) },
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

          {selfId && (
            <Link
              href={`${CLIENTS_PATH}?client=${selfId}`}
              onClick={() => setEnded(false)}
              className="bg-surface hover:bg-surface-raised focus-visible:ring-ring inline-flex h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium outline-none focus-visible:ring-2 lg:h-10"
            >
              <span className="bg-set-working size-2 rounded-full" aria-hidden="true" />
              {t("soloPill")}
              <ArrowRight className="text-muted-foreground size-4" aria-hidden="true" />
            </Link>
          )}
        </div>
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

      {load.kind === "ready" && clients.length === 0 && !selfId && (
        <EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />
      )}

      {load.kind === "ready" && clients.length > 0 && visibleClients.length === 0 && (
        <div className="bg-surface flex flex-col items-center gap-3 rounded-2xl border p-8 text-center">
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

      {load.kind === "ready" && visibleClients.length > 0 && (
        <nav aria-label={t("listLabel")}>
          <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
            {visibleClients.map((client) => {
              const name = nameOf(client);
              const row = activity.get(client.clientId);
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
                <li key={client.clientId}>
                  <Link
                    href={`${CLIENTS_PATH}?client=${client.clientId}`}
                    onClick={() => setEnded(false)}
                    className="bg-surface digest-tile focus-visible:ring-ring flex h-full flex-col justify-between gap-4 rounded-2xl border p-5 outline-none focus-visible:ring-2"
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
                          {initialsOf(name)}
                        </span>
                        <div className="min-w-0">
                          <h2 className="truncate text-base font-semibold tracking-tight">
                            {name}
                          </h2>
                          <p className="text-muted-foreground truncate text-sm">
                            {sinceOf(client)}
                          </p>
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
    </m.div>
  );
}

function WorkspaceBackHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  const t = useTranslations("Clients");
  return (
    <header className="flex flex-col items-start gap-3 border-b pb-4 md:flex-row md:items-center">
      <Link
        href={CLIENTS_PATH}
        className="bg-surface-raised text-foreground focus-visible:ring-ring inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-opacity outline-none hover:opacity-85 focus-visible:ring-2 lg:h-10"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {t("back")}
      </Link>
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted-foreground text-base md:text-sm">{subtitle}</p>}
      </div>
    </header>
  );
}

/** Solo mode: the user's own plan and nutrition targets, with no coaching to end. */
function SelfDetail({
  clientId,
  unit,
  onAssigned,
}: {
  clientId: string;
  unit: LoadUnit | null;
  onAssigned: () => Promise<void>;
}) {
  const t = useTranslations("Clients");
  return (
    <div className="flex flex-col gap-6">
      <WorkspaceBackHeader title={t("you")} subtitle={t("youDetail")} />
      {unit ? <WeeklyDigest clientId={clientId} unit={unit} /> : <LoadingState rows={1} />}
      <ClientPlanAssignment clientId={clientId} self onAssigned={onAssigned} />
      {unit ? (
        <ClientSessions clientId={clientId} name={t("you")} unit={unit} self />
      ) : (
        <LoadingState rows={1} />
      )}
      <NutritionTargetForm clientId={clientId} />
    </div>
  );
}

function ClientDetail({
  clientId,
  name,
  since,
  unit,
  onAssigned,
  onEnded,
}: {
  clientId: string;
  name: string;
  since: string;
  unit: LoadUnit | null;
  onAssigned: () => Promise<void>;
  onEnded: () => Promise<void>;
}) {
  const t = useTranslations("Clients");
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "ending" | "failed">("idle");
  // After Cancel, focus goes back to the button that opened the confirmation.
  const [cancelled, setCancelled] = useState(false);
  // Pain flags acknowledged here, so the workout history marks them too.
  const [acknowledged, setAcknowledged] = useState<ReadonlySet<string>>(new Set());

  async function end() {
    setStep("ending");
    try {
      const res = await api.coach.clients[":clientId"].$delete({ param: { clientId } });
      // 403: already not this coach's client (ended elsewhere). Either way it's gone.
      if (!res.ok && res.status !== 403) return setStep("failed");
      await onEnded();
      router.replace(CLIENTS_PATH);
    } catch {
      setStep("failed");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <WorkspaceBackHeader title={name} subtitle={since} />

      <PainFlagsReview
        clientId={clientId}
        onAcknowledged={(noteId) => {
          setAcknowledged((prev) => new Set([...prev, noteId]));
          // The client list's count follows.
          void onAssigned();
        }}
      />

      {unit ? <WeeklyDigest clientId={clientId} unit={unit} /> : <LoadingState rows={1} />}

      <ClientPlanAssignment clientId={clientId} onAssigned={onAssigned} />

      {unit ? (
        <ClientSessions clientId={clientId} name={name} unit={unit} acknowledged={acknowledged} />
      ) : (
        <LoadingState rows={1} />
      )}

      <NutritionTargetForm clientId={clientId} />

      {step === "failed" && <ErrorNotice>{t("endFailed")}</ErrorNotice>}

      {step === "idle" ? (
        <Button
          ref={cancelled ? focusOnMount : undefined}
          variant="destructive"
          className="h-11 w-full rounded-full md:w-auto md:self-start md:px-5"
          onClick={() => setStep("confirm")}
        >
          {t("end")}
        </Button>
      ) : (
        <section
          aria-labelledby="end-coaching-title"
          className="bg-surface border-danger flex flex-col gap-3 rounded-2xl border p-5"
        >
          <h2
            id="end-coaching-title"
            ref={focusOnMount}
            tabIndex={-1}
            className="font-semibold outline-none"
          >
            {t("endConfirm", { name })}
          </h2>
          <p className="text-muted-foreground text-base md:text-sm">{t("endExplain")}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="destructive"
              className="h-11 w-full rounded-full sm:w-auto sm:px-5"
              focusableWhenDisabled
              disabled={step === "ending"}
              onClick={() => void end()}
            >
              {step === "ending" ? t("ending") : t("endConfirmButton")}
            </Button>
            <Button
              variant="outline"
              className="h-11 w-full rounded-full sm:w-auto sm:px-5"
              disabled={step === "ending"}
              onClick={() => {
                setCancelled(true);
                setStep("idle");
              }}
            >
              {t("cancel")}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
