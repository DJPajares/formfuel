"use client";

import { type LoadUnit, toLocalDateString } from "@formfuel/shared";
import { ChevronRight, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { ErrorNotice } from "@/components/error-notice";
import { ClientPlanAssignment } from "@/components/client-plan-assignment";
import { ClientSessions } from "@/components/client-sessions";
import { InviteClient } from "@/components/invite-client";
import { DetailHeader, ListDetail } from "@/components/list-detail";
import { isSolo, useMe } from "@/components/me-provider";
import { NutritionTargetForm } from "@/components/nutrition-target-form";
import { PainFlagsReview } from "@/components/pain-flags-review";
import { ErrorState, LoadingState } from "@/components/states";
import { WeeklyDigest } from "@/components/weekly-digest";
import { Button } from "@/components/ui/button";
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

/** The coach's clients: invite by link, the active list with each client's week, and a detail
 * pane with their plan, workouts, nutrition targets and ending coaching. In solo mode the user is listed first, to plan for themselves. */
export function CoachClients() {
  const t = useTranslations("Clients");
  const format = useFormatter();
  const selectedId = useSearchParams().get("client");
  const { state: meState } = useMe();
  // Solo mode (PRD §19): the user's own entry, while they have no active coach.
  const selfId = meState.kind === "ready" && isSolo(meState.me) ? meState.me.id : null;
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [ended, setEnded] = useState(false);
  const [activity, setActivity] = useState<Map<string, Activity>>(new Map());
  // Null until the profile says which unit, so loads never show in the wrong one first.
  const unit: LoadUnit | null =
    meState.kind === "ready" ? meState.me.unitPreference : meState.kind === "loading" ? null : "kg";

  // Both at once, so rows don't grow under the coach's finger when activity arrives.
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

  // After a plan change, the list's "x of N this week" follows the new target.
  const refreshActivity = useCallback(async () => setActivity(await fetchActivity()), []);

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev.kind === "ready" ? prev : { kind: "loading" }));
    await fetchBoth();
  }, [fetchBoth]);

  // Sessions this week vs target, last workout and food logging days, or when they joined.
  const detailOf = (client: Client) => {
    const row = activity.get(client.clientId);
    if (!row) return [sinceOf(client)];
    return [
      row.week.target === null
        ? t("activityWeekNoTarget", { completed: row.week.completed })
        : t("activityWeek", { completed: row.week.completed, target: row.week.target }),
      row.lastSessionDate
        ? t("activityLast", {
            date: format.dateTime(utcDate(row.lastSessionDate), {
              dateStyle: "medium",
              timeZone: "UTC",
            }),
          })
        : t("activityNever"),
      t("activityFood", { days: row.foodLogDays }),
    ];
  };

  const nameOf = (client: Client) => client.name || t("unnamed");
  const sinceOf = (client: Client) =>
    t("since", { date: format.dateTime(new Date(client.since), { dateStyle: "medium" }) });

  let list;
  if (load.kind === "loading") list = <LoadingState />;
  else if (load.kind === "failed") {
    list = (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailed")}
        onRetry={() => void refresh()}
      />
    );
  } else if (load.clients.length === 0 && !selfId) {
    list = <EmptyState icon={Users} title={t("emptyTitle")} description={t("emptyBody")} />;
  } else {
    const entries = [
      ...(selfId ? [{ id: selfId, name: t("you"), detail: [t("youHint")], painFlags: 0 }] : []),
      ...load.clients.map((client) => ({
        id: client.clientId,
        name: nameOf(client),
        detail: detailOf(client),
        painFlags: activity.get(client.clientId)?.openPainFlags ?? 0,
      })),
    ];
    list = (
      <nav aria-label={t("listLabel")}>
        <ul className="flex flex-col gap-2">
          {entries.map((entry) => {
            const current = entry.id === selectedId;
            return (
              <li key={entry.id}>
                <Link
                  href={`${CLIENTS_PATH}?client=${entry.id}`}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "bg-surface hover:bg-surface-raised focus-visible:ring-ring flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 outline-none focus-visible:ring-3",
                    current && "border-primary",
                  )}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-medium">{entry.name}</span>
                    {entry.detail.map((line) => (
                      <span key={line} className="text-muted-foreground text-sm tabular-nums">
                        {line}
                      </span>
                    ))}
                    {entry.painFlags > 0 && (
                      <span className="text-danger flex items-center gap-1 text-sm font-medium">
                        <TriangleAlert className="size-4" aria-hidden="true" />
                        {t("activityPain", { count: entry.painFlags })}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="text-muted-foreground size-4" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  const selected =
    selectedId && load.kind === "ready"
      ? (load.clients.find((client) => client.clientId === selectedId) ?? null)
      : undefined;

  let detail;
  if (selectedId && selectedId === selfId) {
    detail = <SelfDetail clientId={selfId} unit={unit} onAssigned={refreshActivity} />;
  } else if (selectedId) {
    detail =
      load.kind === "failed" ? (
        <div className="flex flex-col gap-4">
          <DetailHeader title={t("unnamed")} backHref={CLIENTS_PATH} backLabel={t("back")} />
          <ErrorState
            title={t("loadFailedTitle")}
            description={t("loadFailed")}
            onRetry={() => void refresh()}
          />
        </div>
      ) : selected === undefined ? (
        <LoadingState rows={1} />
      ) : selected === null ? (
        <div className="flex flex-col gap-4">
          <DetailHeader title={t("unnamed")} backHref={CLIENTS_PATH} backLabel={t("back")} />
          <p className="text-muted-foreground text-base md:text-sm">{t("notFound")}</p>
        </div>
      ) : (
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
      );
  }

  return (
    <ListDetail
      list={
        <div className="flex flex-col gap-4">
          <InviteClient />
          {/* Announced, and focused so keyboard users land on it after the detail closes. */}
          <p
            ref={ended ? focusOnMount : undefined}
            tabIndex={-1}
            className="text-sm outline-none empty:hidden"
            aria-live="polite"
          >
            {ended ? t("ended") : ""}
          </p>
          {list}
        </div>
      }
      detail={detail}
      emptyDetail={
        <p className="text-muted-foreground bg-surface rounded-lg border p-6 text-base md:text-sm">
          {t("selectClient")}
        </p>
      }
    />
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
      <div className="flex flex-col gap-1">
        <DetailHeader title={t("you")} backHref={CLIENTS_PATH} backLabel={t("back")} />
        <p className="text-muted-foreground text-base md:text-sm">{t("youDetail")}</p>
      </div>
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
      <div className="flex flex-col gap-1">
        <DetailHeader title={name} backHref={CLIENTS_PATH} backLabel={t("back")} />
        <p className="text-muted-foreground text-base md:pl-0 md:text-sm">{since}</p>
      </div>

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
          className="h-11 w-full md:w-auto md:self-start"
          onClick={() => setStep("confirm")}
        >
          {t("end")}
        </Button>
      ) : (
        <section
          aria-labelledby="end-coaching"
          className="bg-surface flex flex-col gap-3 rounded-lg border p-4"
        >
          <h3
            id="end-coaching"
            ref={focusOnMount}
            tabIndex={-1}
            className="font-medium outline-none"
          >
            {t("endConfirm", { name })}
          </h3>
          <p className="text-muted-foreground text-base md:text-sm">{t("endExplain")}</p>
          <div className="flex flex-col gap-3 md:flex-row">
            <Button
              variant="destructive"
              className="h-11 w-full md:w-auto"
              focusableWhenDisabled
              disabled={step === "ending"}
              onClick={() => void end()}
            >
              {step === "ending" ? t("ending") : t("endConfirmButton")}
            </Button>
            <Button
              variant="outline"
              className="h-11 w-full md:w-auto"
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
