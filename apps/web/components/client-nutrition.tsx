"use client";

import { DAY_TYPES, type DayType, resolveDayType, toLocalDateString } from "@formfuel/shared";
import { Apple, Dumbbell, Moon, RotateCcw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { formatEnergy, formatGrams } from "@/lib/format";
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
  dayType: DayType;
  training: NutritionTargetDto | null;
  rest: NutritionTargetDto | null;
  activeTarget: NutritionTargetDto | null;
}

function overrideStorageKey(clientId: string, localDate: string) {
  return `formfuel:day-type-override:${clientId}:${localDate}`;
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

/** Client Nutrition tab: shows today's effective calorie and macro target with day-type override. */
export function ClientNutrition() {
  const t = useTranslations("Nutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const { state: meState } = useMe();
  const clientId = meState.kind === "ready" ? meState.me.id : null;

  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [today, setToday] = useState<string>("");
  const [data, setData] = useState<NutritionTargetsDayDto | null>(null);
  const [override, setOverride] = useState<DayType | null>(null);

  useEffect(() => {
    if (!clientId || loadState !== "loading") return;
    let active = true;
    const localDate = toLocalDateString();
    void api.clients[":clientId"].nutrition.targets
      .$get({
        param: { clientId },
        query: { date: localDate },
      })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setLoadState("failed");
        const body = (await res.json()) as NutritionTargetsDayDto;
        if (!active) return;
        setToday(localDate);
        setData(body);
        setOverride(readOverride(clientId, localDate));
        setLoadState("ready");
      })
      .catch(() => {
        if (active) setLoadState("failed");
      });
    return () => {
      active = false;
    };
  }, [clientId, loadState]);

  if (!clientId || loadState === "loading") return <LoadingState rows={2} />;
  if (loadState === "failed" || !data) {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setLoadState("loading")}
      />
    );
  }

  const autoDayType: DayType = data.hasWorkout ? "training" : "rest";
  const effectiveOverride = override !== null && override !== autoDayType ? override : null;
  const resolved = resolveDayType({
    localDate: today,
    sessionDates: data.hasWorkout ? [today] : [],
    override: effectiveOverride,
  });
  const activeTarget = resolved.dayType === "training" ? data.training : data.rest;
  const otherDayType: DayType = resolved.dayType === "training" ? "rest" : "training";
  const otherTarget = otherDayType === "training" ? data.training : data.rest;

  function selectDayType(next: DayType) {
    if (!clientId) return;
    const nextOverride = next === autoDayType ? null : next;
    setOverride(nextOverride);
    writeOverride(clientId, today, nextOverride);
  }

  function resetOverride() {
    if (!clientId) return;
    setOverride(null);
    writeOverride(clientId, today, null);
  }

  const hasAnyTarget = data.training !== null || data.rest !== null;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      {/* Day type selector */}
      <section
        aria-label={t("dayTypeSection")}
        className="bg-card flex flex-col gap-3 rounded-xl border p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">{t("todayDayType")}</h2>
            <p className="text-muted-foreground text-sm">
              {resolved.source === "override"
                ? t("sourceOverride")
                : resolved.source === "workout"
                  ? t("sourceWorkout")
                  : t("sourceRest")}
            </p>
          </div>
          {effectiveOverride !== null && (
            <Button
              type="button"
              variant="ghost"
              className="h-11 gap-1.5 lg:h-9"
              onClick={resetOverride}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              {t("resetAuto")}
            </Button>
          )}
        </div>

        <ToggleGroup
          aria-label={t("todayDayType")}
          value={[resolved.dayType]}
          onValueChange={(groupValue) => {
            const next = groupValue[0] as DayType | undefined;
            if (next) selectDayType(next);
          }}
          className="grid w-full grid-cols-2 gap-2"
        >
          {DAY_TYPES.map((type) => {
            const active = resolved.dayType === type;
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

      {!hasAnyTarget ? (
        <EmptyState icon={Apple} title={t("noTargetsTitle")} description={t("noTargetsBody")} />
      ) : !activeTarget ? (
        <EmptyState
          icon={Apple}
          title={t(`missingTargetTitle_${resolved.dayType}`)}
          description={t("missingDayTargetBody")}
          action={
            otherTarget ? (
              <Button
                type="button"
                variant="outline"
                className="mt-2 h-11"
                onClick={() => selectDayType(otherDayType)}
              >
                {t("switchToOtherDay", { dayType: t(`dayType_${otherDayType}`) })}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <section aria-label={t("targetSection")} className="flex flex-col gap-4">
          <div className="bg-card flex flex-col gap-1 rounded-xl border p-5">
            <span className="text-muted-foreground text-sm font-medium">
              {t("caloriesHeading", { dayType: t(`dayType_${resolved.dayType}`) })}
            </span>
            <p className="text-3xl font-semibold tracking-tight tabular-nums md:text-4xl">
              {formatEnergy(tUnits, activeTarget.kcal)}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="bg-card flex flex-col gap-1 rounded-xl border p-4">
              <span className="text-muted-foreground text-sm">{t("protein")}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {formatGrams(format, activeTarget.proteinG)}
              </span>
            </div>
            <div className="bg-card flex flex-col gap-1 rounded-xl border p-4">
              <span className="text-muted-foreground text-sm">{t("carbs")}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {formatGrams(format, activeTarget.carbsG)}
              </span>
            </div>
            <div className="bg-card flex flex-col gap-1 rounded-xl border p-4">
              <span className="text-muted-foreground text-sm">{t("fat")}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {formatGrams(format, activeTarget.fatG)}
              </span>
            </div>
          </div>

          {otherTarget && (
            <p className="text-muted-foreground text-sm tabular-nums">
              {t("otherTargetSummary", {
                dayType: t(`dayType_${otherDayType}`),
                kcal: formatEnergy(tUnits, otherTarget.kcal),
              })}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
