"use client";

import { formatDuration, type LoadUnit, type SetType, toDisplayLoad } from "@formfuel/shared";
import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AvailableAtText } from "@/components/available-at";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface LastTime {
  localDate: string;
  sets: { setType: SetType; reps: number; loadKg: number; durationSeconds: number | null }[];
}

/** One answer per client and exercise while a session editor is open (it clears this on close). */
const cache = new Map<string, Promise<LastTime | null>>();
/** Each client's "Available at" by exercise id, one read per client while an editor is open. */
const availabilityCache = new Map<string, Promise<Map<string, string> | null>>();

/**
 * Forgets every client's history and "Available at" kept in this tab: when an editor closes, and
 * at sign-out.
 */
export function clearLastTimeCache() {
  cache.clear();
  availabilityCache.clear();
}

function fetchAvailability(clientId: string): Promise<Map<string, string> | null> {
  let pending = availabilityCache.get(clientId);
  if (!pending) {
    const failed = () => {
      availabilityCache.delete(clientId);
      return null;
    };
    pending = api.clients[":clientId"]["exercise-availability"]
      .$get({ param: { clientId } })
      .then(async (res) => {
        if (!res.ok) return failed();
        const { exercises } = await res.json();
        return new Map(exercises.flatMap((e) => (e.text ? [[e.exerciseId, e.text] as const] : [])));
      })
      .catch(failed);
    availabilityCache.set(clientId, pending);
  }
  return pending;
}

/** Where the client can do an exercise ("Available at", their own text), or null. */
function useClientAvailability(clientId: string | null, exerciseId: string | null) {
  const [state, setState] = useState<{ key: string; value: string | null } | null>(null);
  const key = clientId && exerciseId ? `${clientId}:${exerciseId}` : null;
  useEffect(() => {
    if (!clientId || !exerciseId) return;
    let active = true;
    void fetchAvailability(clientId).then((map) => {
      if (active)
        setState({ key: `${clientId}:${exerciseId}`, value: map?.get(exerciseId) ?? null });
    });
    return () => {
      active = false;
    };
  }, [clientId, exerciseId]);
  return state && state.key === key ? state.value : null;
}

/** For the coach: where the client says they can do this exercise. Nothing when not set. */
export function ClientAvailableAtNote({
  clientId,
  exerciseId,
}: {
  clientId: string | null;
  exerciseId: string;
}) {
  const t = useTranslations("AvailableAt");
  const text = useClientAvailability(clientId, exerciseId);
  if (!text) return null;
  return (
    <p className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {t("coachTitle")}
      </span>
      <AvailableAtText text={text} className="text-foreground" />
    </p>
  );
}

function fetchLastTime(clientId: string, exerciseId: string): Promise<LastTime | null> {
  const key = `${clientId}:${exerciseId}`;
  let pending = cache.get(key);
  if (!pending) {
    // A failed read isn't kept, so it can be tried again next time.
    const failed = () => {
      cache.delete(key);
      return null;
    };
    pending = api.clients[":clientId"].exercises[":exerciseId"].last
      .$get({ param: { clientId, exerciseId } })
      .then(async (res) => (res.ok ? (await res.json()).last : failed()))
      .catch(failed);
    cache.set(key, pending);
  }
  return pending;
}

/** What the client logged for an exercise last time, or null (unknown, loading or never). */
export function useLastTime(clientId: string | null, exerciseId: string | null) {
  const [state, setState] = useState<{ key: string; value: LastTime | null } | null>(null);
  const key = clientId && exerciseId ? `${clientId}:${exerciseId}` : null;

  useEffect(() => {
    if (!clientId || !exerciseId) return;
    let active = true;
    // A moment's wait, so moving the pointer down a list doesn't ask for every exercise.
    const timer = setTimeout(() => {
      void fetchLastTime(clientId, exerciseId).then((value) => {
        if (active) setState({ key: `${clientId}:${exerciseId}`, value });
      });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [clientId, exerciseId]);

  return state && state.key === key ? state.value : null;
}

const toDate = (date: string) => {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};

/** "3 × 10 @ 26 kg" or "3 × 45s" when every working set matched, else each set listed. */
function useSummary(last: LastTime, unit: LoadUnit): string {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  const working = last.sets.filter((s) => s.setType === "working");
  const sets = working.length > 0 ? working : last.sets;
  if (sets.every((s) => s.durationSeconds != null)) {
    const durations = [...new Set(sets.map((s) => s.durationSeconds!))];
    return durations.length === 1
      ? t("cardScheme", { count: sets.length, reps: formatDuration(durations[0]!) })
      : format.list(
          sets.map((s) => formatDuration(s.durationSeconds!)),
          { type: "unit" },
        );
  }
  const loads = [...new Set(sets.map((s) => s.loadKg))];
  const reps = [...new Set(sets.map((s) => s.reps))];
  const load = (kg: number) => format.number(toDisplayLoad(kg, unit), { maximumFractionDigits: 2 });
  if (loads.length === 1) {
    const repsText =
      reps.length === 1
        ? t("cardScheme", { count: sets.length, reps: String(reps[0]) })
        : format.list(
            sets.map((s) => String(s.reps)),
            { type: "unit" },
          );
    return loads[0] === 0
      ? repsText
      : t("lastTimeAt", { reps: repsText, load: load(loads[0]!), unit });
  }
  return format.list(
    sets.map((s) =>
      s.loadKg === 0
        ? String(s.reps)
        : t("lastTimeAt", { reps: String(s.reps), load: load(s.loadKg), unit }),
    ),
    { type: "unit" },
  );
}

function Summary({ last, unit }: { last: LastTime; unit: LoadUnit }) {
  const t = useTranslations("PlanBuilder");
  const format = useFormatter();
  const summary = useSummary(last, unit);
  const date = format.dateTime(toDate(last.localDate), { day: "numeric", month: "short" });
  return (
    <>
      <span className="font-semibold tabular-nums">{summary}</span>
      <span className="text-muted-foreground">{t("lastTimeOn", { date })}</span>
    </>
  );
}

/**
 * "Last time: 3 × 10 @ 26 kg · 26 Nov", from the client's history, so the coach plans from where
 * the client is. Renders nothing without a client, or before the client has logged it.
 */
export function LastTimeNote({
  clientId,
  exerciseId,
  unit,
  className,
}: {
  clientId: string | null;
  exerciseId: string;
  unit: LoadUnit;
  className?: string;
}) {
  const t = useTranslations("PlanBuilder");
  const last = useLastTime(clientId, exerciseId);
  if (!last || last.sets.length === 0) return null;
  return (
    <p
      className={cn(
        "bg-surface-raised/60 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl px-3 py-2 text-sm",
        className,
      )}
    >
      <History className="text-primary size-4 shrink-0" aria-hidden="true" />
      <span className="text-muted-foreground">{t("lastTimeLabel")}</span>
      <Summary last={last} unit={unit} />
    </p>
  );
}
