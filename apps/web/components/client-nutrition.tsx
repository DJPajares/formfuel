"use client";

import {
  DAY_TYPES,
  DEFAULT_NUTRITION_LEVEL,
  type DayType,
  type DayTypeSource,
  type MealPick,
  type NutritionLevel,
  resolveDayType,
  toLocalDateString,
} from "@formfuel/shared";
import { Apple, Dumbbell, Moon, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { FoodLog, RemainingSummary } from "@/components/food-log";
import { NutritionCheckIn } from "@/components/nutrition-check-in";
import { cachedScheduledOn } from "@/components/client-plan";
import { useMe } from "@/components/me-provider";
import { SoloSetupLink, useIsSolo } from "@/components/solo-setup-link";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { readCache, writeCache } from "@/lib/offline/food";
import { formatEnergy } from "@/lib/format";
import { DAY_TYPE_OVERRIDE_PREFIX } from "@/lib/sign-out";
import { cn } from "@/lib/utils";

interface NutritionTargetDto {
  id: string;
  dayType: DayType;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  effectiveFrom: string;
}

interface NutritionTargetsDayDto {
  date: string;
  hasWorkout: boolean;
  /** A calendar-mode workout is scheduled on this date (PRD §8.3, §12). */
  scheduled: boolean;
  dayType: DayType;
  training: NutritionTargetDto | null;
  rest: NutritionTargetDto | null;
  activeTarget: NutritionTargetDto | null;
  /** Absent in targets saved on the device before tracking levels existed. */
  level?: NutritionLevel;
  picks?: MealPick[];
}

function overrideStorageKey(clientId: string, localDate: string) {
  return `${DAY_TYPE_OVERRIDE_PREFIX}${clientId}:${localDate}`;
}

function readOverride(clientId: string, localDate: string): DayType | null {
  try {
    const raw = localStorage.getItem(overrideStorageKey(clientId, localDate));
    return raw === "training" || raw === "rest" ? raw : null;
  } catch {
    return null;
  }
}

function writeOverride(clientId: string, localDate: string, value: DayType | null): void {
  try {
    const key = overrideStorageKey(clientId, localDate);
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable; in-memory override still works for this session.
  }
}

const TARGETS_CACHE_KEY = "nutrition-targets";

/** The local date, updated when the app returns to the foreground on a new day. */
function useToday(): string {
  const [today, setToday] = useState(() => toLocalDateString());
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") setToday(toLocalDateString());
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  return today;
}

/**
 * Client Nutrition tab: today's target with the day-type override, what is left, and the food
 * log. Targets come from the network, or from the copy saved on this device when offline.
 */
export function ClientNutrition() {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;
  // A solo user sets their own targets (PRD §19).
  const solo = useIsSolo();
  const today = useToday();

  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [loadedFor, setLoadedFor] = useState("");
  const [data, setData] = useState<NutritionTargetsDayDto | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [override, setOverride] = useState<DayType | null>(null);

  if (loadState === "ready" && loadedFor !== today) {
    // A new day started while the tab was open: load that day's targets.
    setLoadState("loading");
  }

  useEffect(() => {
    if (!clientId || loadState !== "loading") return;
    let active = true;
    const localDate = today;
    const useCached = async () => {
      const cached = await readCache<NutritionTargetsDayDto>(clientId, TARGETS_CACHE_KEY).catch(
        () => undefined,
      );
      if (!active) return;
      if (!cached) return setLoadState("failed");
      // Saved for another day: the targets still hold, but that day's workout doesn't.
      setData(
        cached.date === localDate
          ? cached
          : {
              ...cached,
              date: localDate,
              hasWorkout: false,
              scheduled: cachedScheduledOn(clientId, localDate),
            },
      );
      setFromCache(true);
      setLoadedFor(localDate);
      setOverride(readOverride(clientId, localDate));
      setLoadState("ready");
    };
    void api.clients[":clientId"].nutrition.targets
      .$get({
        param: { clientId },
        query: { date: localDate },
      })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return useCached();
        const body = (await res.json()) as NutritionTargetsDayDto;
        if (!active) return;
        void writeCache(clientId, TARGETS_CACHE_KEY, body).catch(() => undefined);
        setData(body);
        setFromCache(false);
        setLoadedFor(localDate);
        setOverride(readOverride(clientId, localDate));
        setLoadState("ready");
      })
      .catch(() => (active ? useCached() : undefined));
    return () => {
      active = false;
    };
  }, [clientId, loadState, today]);

  if (!clientId) return <LoadingState rows={2} />;

  // The coach's tracking level and picks come with the targets; until they load, or when they
  // can't, the default level applies (PRD §12.3).
  const level = data?.level ?? DEFAULT_NUTRITION_LEVEL;
  const picks = data?.picks ?? [];

  // The food log never waits on the targets: it reads and writes the device's store, so it
  // works while targets load, offline, or when they fail to load (PRD §20.1).
  const layout = (top: ReactNode, bottom: ReactNode) => (
    <div className="grid w-full gap-6 md:grid-cols-2 md:grid-rows-[auto_1fr] md:items-start">
      <div className="flex flex-col gap-6 md:col-start-1 md:row-start-1">{top}</div>
      <div className="md:col-start-2 md:row-span-2 md:row-start-1">
        <FoodLog clientId={clientId} localDate={today} level={level} picks={picks} />
      </div>
      <div className="flex flex-col gap-6 md:col-start-1 md:row-start-2">{bottom}</div>
    </div>
  );

  // Check-in only: one card, no food log or numbers.
  if (loadState === "ready" && level === "check_in") {
    return (
      <div className="w-full max-w-xl">
        <NutritionCheckIn clientId={clientId} localDate={today} />
      </div>
    );
  }

  if (loadState === "loading") return layout(<LoadingState rows={2} />, null);
  if (loadState === "failed" || !data) {
    return layout(
      <>
        <RemainingSummary
          clientId={clientId}
          localDate={today}
          target={null}
          heading={t("eatenToday")}
        />
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setLoadState("loading")}
        />
      </>,
      null,
    );
  }

  // A cache from before calendar mode has no `scheduled`: treat it as not scheduled.
  const scheduled = data.scheduled === true;
  const autoDayType: DayType = data.hasWorkout || scheduled ? "training" : "rest";
  const effectiveOverride = override !== null && override !== autoDayType ? override : null;
  const resolved = resolveDayType({
    localDate: loadedFor,
    sessionDates: data.hasWorkout ? [loadedFor] : [],
    scheduledDates: scheduled ? [loadedFor] : [],
    override: effectiveOverride,
  });
  const activeTarget = resolved.dayType === "training" ? data.training : data.rest;
  const otherDayType: DayType = resolved.dayType === "training" ? "rest" : "training";
  const otherTarget = otherDayType === "training" ? data.training : data.rest;

  function selectDayType(next: DayType) {
    if (!clientId) return;
    const nextOverride = next === autoDayType ? null : next;
    setOverride(nextOverride);
    writeOverride(clientId, loadedFor, nextOverride);
  }

  function resetOverride() {
    if (!clientId) return;
    setOverride(null);
    writeOverride(clientId, loadedFor, null);
  }

  const hasAnyTarget = data.training !== null || data.rest !== null;

  return layout(
    <>
      {fromCache && <p className="text-muted-foreground text-sm">{t("offlineTargets")}</p>}
      <RemainingSummary
        clientId={clientId}
        localDate={loadedFor}
        level={level}
        target={activeTarget}
        heading={
          activeTarget
            ? t("caloriesHeading", { dayType: t(`dayType_${resolved.dayType}`) })
            : t("eatenToday")
        }
      />
    </>,
    <>
      <DayTypeSection
        resolvedDayType={resolved.dayType}
        source={resolved.source}
        showReset={effectiveOverride !== null}
        onSelect={selectDayType}
        onReset={resetOverride}
      />

      {!hasAnyTarget ? (
        <EmptyState
          icon={Apple}
          title={t("noTargetsTitle")}
          description={t(solo ? "noTargetsBodySolo" : "noTargetsBody")}
          action={<SoloSetupLink to="nutrition" />}
        />
      ) : !activeTarget ? (
        <EmptyState
          icon={Apple}
          title={t(`missingTargetTitle_${resolved.dayType}`)}
          description={t(solo ? "missingDayTargetBodySolo" : "missingDayTargetBody")}
          action={
            (solo || otherTarget) && (
              <div className="flex w-full flex-col items-center gap-3 md:w-auto md:flex-row">
                <SoloSetupLink to="nutrition" />
                {otherTarget && (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 w-full md:w-auto"
                    onClick={() => selectDayType(otherDayType)}
                  >
                    {t("switchToOtherDay", { dayType: t(`dayType_${otherDayType}`) })}
                  </Button>
                )}
              </div>
            )
          }
        />
      ) : null}

      {activeTarget && otherTarget && (
        <p className="text-muted-foreground text-sm tabular-nums">
          {t("otherTargetSummary", {
            dayType: t(`dayType_${otherDayType}`),
            kcal: formatEnergy(tUnits, otherTarget.kcal),
          })}
        </p>
      )}
    </>,
  );
}

function DayTypeSection({
  resolvedDayType,
  source,
  showReset,
  onSelect,
  onReset,
}: {
  resolvedDayType: DayType;
  source: DayTypeSource;
  showReset: boolean;
  onSelect: (next: DayType) => void;
  onReset: () => void;
}) {
  const t = useTranslations("Nutrition");
  return (
    <section
      aria-label={t("dayTypeSection")}
      className="bg-card flex flex-col gap-3 rounded-xl border p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold">{t("todayDayType")}</h2>
          <p className="text-muted-foreground text-sm">
            {source === "override"
              ? t("sourceOverride")
              : source === "workout"
                ? t("sourceWorkout")
                : source === "scheduled"
                  ? t("sourceScheduled")
                  : t("sourceRest")}
          </p>
        </div>
        {showReset && (
          <Button type="button" variant="ghost" className="h-11 gap-1.5 lg:h-9" onClick={onReset}>
            <RotateCcw className="size-4" aria-hidden="true" />
            {t("resetAuto")}
          </Button>
        )}
      </div>

      <ToggleGroup
        aria-label={t("todayDayType")}
        value={[resolvedDayType]}
        onValueChange={(groupValue) => {
          const next = groupValue[0] as DayType | undefined;
          if (next) onSelect(next);
        }}
        className="grid w-full grid-cols-2 gap-2"
      >
        {DAY_TYPES.map((type) => {
          const active = resolvedDayType === type;
          const Icon = type === "training" ? Dumbbell : Moon;
          return (
            <ToggleGroupItem
              key={type}
              value={type}
              variant="outline"
              className="border-border bg-surface-raised/40 text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground h-auto min-h-12 gap-2 px-3"
            >
              <Icon
                className={cn("size-4 shrink-0", active && "text-primary")}
                aria-hidden="true"
              />
              {t(`dayType_${type}`)}
            </ToggleGroupItem>
          );
        })}
      </ToggleGroup>
    </section>
  );
}
