"use client";

import {
  DAY_TYPES,
  DEFAULT_NUTRITION_LEVEL,
  type DayType,
  type DayTypeSource,
  type MealPick,
  type NutritionLevel,
  resolveDayType,
  sumMacros,
  toLocalDateString,
} from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Apple, ArrowLeftRight, Dumbbell, Moon, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { FoodLog, RemainingSummary } from "@/components/food-log";
import { FuelMenuSection } from "@/components/fuel-menu";
import { NutritionCheckIn } from "@/components/nutrition-check-in";
import { cachedScheduledOn } from "@/components/client-plan";
import { isSolo, useMe } from "@/components/me-provider";
import { SoloSetupLink, useIsSolo } from "@/components/solo-setup-link";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { entriesOn, readCache, writeCache } from "@/lib/offline/food";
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
 * Client Nutrition tab: the day type beside the title, what is left of today's target, and the food
 * log. Targets come from the network, or from the copy saved on this device when offline.
 */
export function ClientNutrition() {
  const t = useTranslations("Nutrition");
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

  const todayEntries = useLiveQuery(
    async () => (clientId ? entriesOn(clientId, today) : []),
    [clientId, today],
  );
  const totals = sumMacros(todayEntries ?? []);

  const page = (content: ReactNode, dayType?: ReactNode) => (
    <div className="flex w-full flex-col gap-4 md:gap-6">
      <PageHeader title={t("title")} actions={dayType} />
      {content}
    </div>
  );
  if (!clientId) return page(<LoadingState rows={2} />);

  // The coach's tracking level and picks come with the targets; until they load, or when they
  // can't, the default level applies (PRD §12.3).
  const level = data?.level ?? DEFAULT_NUTRITION_LEVEL;
  const picks = data?.picks ?? [];

  // The food log never waits on the targets: it reads and writes the device's store, so it
  // works while targets load, offline, or when they fail to load (PRD §20.1).
  const layout = (top: ReactNode, bottom: ReactNode, dayType?: ReactNode) =>
    page(
      // The room at the end keeps the last row clear of the floating "Log a meal".
      // On phone, Fuel Menu sits directly below Remaining before the food log; on md+, FoodLog
      // sits in the right column spanning both rows.
      <div className="grid w-full gap-6 pb-18 md:grid-cols-2 md:grid-rows-[auto_1fr] md:items-start lg:pb-0">
        <div className="flex flex-col gap-4 md:col-start-1 md:row-start-1">{top}</div>
        {bottom && (
          <div className="flex flex-col gap-6 md:col-start-1 md:row-start-2">{bottom}</div>
        )}
        <div className="md:col-start-2 md:row-span-2 md:row-start-1">
          <FoodLog clientId={clientId} localDate={today} level={level} picks={picks} />
        </div>
      </div>,
      dayType,
    );

  // Check-in only: check-in card plus the Fuel Menu as a visual meal-idea deck (no macro numbers).
  if (loadState === "ready" && level === "check_in") {
    const checkInDayType: DayType =
      data?.hasWorkout || data?.scheduled === true ? "training" : "rest";
    return page(
      <div className="grid w-full gap-6 md:grid-cols-2 md:items-start">
        <NutritionCheckIn clientId={clientId} localDate={today} />
        <FuelMenuSection
          clientId={clientId}
          localDate={today}
          dayType={checkInDayType}
          level="check_in"
          target={null}
          totals={totals}
        />
      </div>,
    );
  }

  const fallbackDayType: DayType = cachedScheduledOn(clientId, today) ? "training" : "rest";
  const offlineFuelMenu = (
    <FuelMenuSection
      clientId={clientId}
      localDate={today}
      dayType={fallbackDayType}
      level={level}
      target={null}
      totals={totals}
    />
  );

  if (loadState === "loading") return layout(<LoadingState rows={2} />, offlineFuelMenu);
  if (loadState === "failed" || !data) {
    return layout(
      <>
        <RemainingSummary clientId={clientId} localDate={today} target={null} />
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setLoadState("loading")}
        />
      </>,
      offlineFuelMenu,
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
  const noCoach = meState.kind === "ready" && !meState.me.hasActiveCoach && !isSolo(meState.me);

  return layout(
    <>
      {fromCache && <p className="text-muted-foreground text-sm">{t("offlineTargets")}</p>}
      <RemainingSummary
        clientId={clientId}
        localDate={loadedFor}
        level={level}
        target={activeTarget}
      />
    </>,
    <>
      <FuelMenuSection
        clientId={clientId}
        localDate={loadedFor}
        dayType={resolved.dayType}
        level={level}
        target={activeTarget}
        totals={totals}
      />
      {!activeTarget &&
        (!hasAnyTarget ? (
          <EmptyState
            icon={Apple}
            title={t("noTargetsTitle")}
            description={t(
              solo ? "noTargetsBodySolo" : noCoach ? "noTargetsBodyNoCoach" : "noTargetsBody",
            )}
            action={
              noCoach ? (
                <Link
                  href="/invite"
                  className={buttonVariants({
                    className: "h-12 w-full rounded-full md:w-auto md:px-6",
                  })}
                >
                  {t("enterCoachCode")}
                </Link>
              ) : (
                <SoloSetupLink to="nutrition" />
              )
            }
          />
        ) : (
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
                      variant="secondary"
                      className="h-11 w-full rounded-full px-5 md:w-auto"
                      onClick={() => selectDayType(otherDayType)}
                    >
                      {t("switchToOtherDay", { dayType: t(`dayType_${otherDayType}`) })}
                    </Button>
                  )}
                </div>
              )
            }
          />
        ))}
    </>,
    <DayTypePicker
      level={level}
      resolvedDayType={resolved.dayType}
      source={resolved.source}
      targets={data}
      showReset={effectiveOverride !== null}
      onSelect={selectDayType}
      onReset={resetOverride}
    />,
  );
}

/**
 * Which target today counts against (PRD §12.1), beside the page title: the day type, and in a
 * popover why it is that, both targets to pick from, and the way back to automatic.
 */
function DayTypePicker({
  level,
  resolvedDayType,
  source,
  targets,
  showReset,
  onSelect,
  onReset,
}: {
  level: NutritionLevel;
  resolvedDayType: DayType;
  source: DayTypeSource;
  targets: Record<DayType, NutritionTargetDto | null>;
  showReset: boolean;
  onSelect: (next: DayType) => void;
  onReset: () => void;
}) {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  return (
    <Popover>
      <PopoverTrigger
        aria-label={t("changeDayType", { dayType: t(`dayType_${resolvedDayType}`) })}
        className={buttonVariants({
          variant: "secondary",
          className: "h-11 gap-2 rounded-full px-3.5 text-sm font-semibold md:px-4",
        })}
      >
        <ArrowLeftRight className="size-4 max-[23.4rem]:hidden" aria-hidden="true" />
        <span className="max-[23.4rem]:hidden">{t(`dayType_${resolvedDayType}`)}</span>
        <span className="min-[23.4rem]:hidden">{t(`dayTypeShort_${resolvedDayType}`)}</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="bg-card w-80 max-w-[calc(100vw-2rem)] gap-3 rounded-3xl p-4 shadow-xl"
      >
        <PopoverHeader>
          <PopoverTitle className="text-lg font-semibold tracking-tight">
            {t("todayDayType")}
          </PopoverTitle>
          <PopoverDescription>
            {source === "override"
              ? t("sourceOverride")
              : source === "workout"
                ? t("sourceWorkout")
                : source === "scheduled"
                  ? t("sourceScheduled")
                  : t("sourceRest")}
          </PopoverDescription>
        </PopoverHeader>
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
            const target = targets[type];
            return (
              <ToggleGroupItem
                key={type}
                value={type}
                className="bg-surface-raised text-muted-foreground hover:text-foreground aria-pressed:bg-foreground aria-pressed:text-background h-auto min-h-20 flex-col gap-1 rounded-2xl px-3 py-3"
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {t(`dayType_${type}`)}
                </span>
                {/* Hand portions never show calories (PRD §12.3). */}
                {(!target || level !== "portions") && (
                  <span className={cn("text-sm font-normal tabular-nums", active && "opacity-80")}>
                    {target ? formatEnergy(tUnits, target.kcal) : t("noTargetShort")}
                  </span>
                )}
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
        {showReset && (
          <Button
            type="button"
            variant="ghost"
            className="h-11 gap-1.5 rounded-full lg:h-9"
            onClick={onReset}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {t("resetAuto")}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
