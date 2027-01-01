"use client";

import {
  type FoodInput,
  type FuelMenuItemInput,
  type FuelMenuItemRecord,
  type MealPick,
  type NutritionCheckInRecord,
  type NutritionLevel,
  NUTRITION_LEVELS,
  previousLocalDate,
  sumMacros,
  toLocalDateString,
} from "@formfuel/shared";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { MacroLine } from "@/components/favorite-meals";
import { FuelMenuPickerSheet } from "@/components/fuel-menu";
import { LogMealSheet } from "@/components/log-meal-sheet";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api } from "@/lib/api";
import { formatEnergy } from "@/lib/format";
import { utcDate } from "@/components/weekly-digest-data";
import { cn } from "@/lib/utils";

interface TrackingData {
  level: NutritionLevel;
  picks: MealPick[];
}

/**
 * The coach's side of low-effort logging (PRD §12.3) on a client's Nutrition page: how much the
 * client tracks, the meals suggested to them as one-tap adds, and their last 7 days. In solo mode
 * `self` is true and the words speak to the user.
 */
export function CoachNutritionTracking({ clientId, self }: { clientId: string; self: boolean }) {
  const t = useTranslations("CoachNutrition");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [data, setData] = useState<TrackingData>({ level: "calories_protein", picks: [] });

  useEffect(() => {
    if (state !== "loading") return;
    let active = true;
    void api.clients[":clientId"].nutrition.targets
      .$get({ param: { clientId }, query: { date: toLocalDateString() } })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setState("failed");
        const body = await res.json();
        if (!active) return;
        setData({ level: body.level, picks: body.picks });
        setState("ready");
      })
      .catch(() => active && setState("failed"));
    return () => {
      active = false;
    };
  }, [clientId, state]);

  if (state === "loading") return <LoadingState rows={2} />;
  if (state === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setState("loading")}
      />
    );
  }
  return (
    <div className="flex flex-col gap-8">
      <LevelPicker
        clientId={clientId}
        self={self}
        level={data.level}
        onSaved={(level) => setData((prev) => ({ ...prev, level }))}
      />
      <CoachFuelMenu clientId={clientId} self={self} level={data.level} />
      {data.level !== "check_in" && (
        <MealPicks
          clientId={clientId}
          self={self}
          level={data.level}
          picks={data.picks}
          onChange={(picks) => setData((prev) => ({ ...prev, picks }))}
        />
      )}
      <LastWeek clientId={clientId} />
    </div>
  );
}

function LevelPicker({
  clientId,
  self,
  level,
  onSaved,
}: {
  clientId: string;
  self: boolean;
  level: NutritionLevel;
  onSaved: (level: NutritionLevel) => void;
}) {
  const t = useTranslations("CoachNutrition");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  async function choose(next: NutritionLevel) {
    if (next === level || status === "saving") return;
    const previous = level;
    onSaved(next);
    setStatus("saving");
    try {
      const res = await api.clients[":clientId"].nutrition.level.$put({
        param: { clientId },
        json: { level: next },
      });
      if (!res.ok) throw new Error("save_failed");
      setStatus("saved");
    } catch {
      onSaved(previous);
      setStatus("failed");
    }
  }

  return (
    <section aria-labelledby="tracking-level-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="tracking-level-heading" className="text-base font-semibold">
          {t(self ? "levelHeadingSelf" : "levelHeading")}
        </h3>
        <p className="text-muted-foreground text-sm">{t("levelHint")}</p>
      </div>
      <ToggleGroup
        aria-labelledby="tracking-level-heading"
        value={[level]}
        onValueChange={(value) => {
          const next = value[0] as NutritionLevel | undefined;
          if (next) void choose(next);
        }}
        className="grid w-full gap-2 @[40rem]:grid-cols-2"
      >
        {NUTRITION_LEVELS.map((key) => (
          <ToggleGroupItem
            key={key}
            value={key}
            variant="outline"
            className="border-border bg-card hover:bg-card hover:border-primary/60 aria-pressed:border-primary aria-pressed:bg-primary/10 h-auto min-h-20 w-full flex-col items-start justify-start gap-1 rounded-xl border-2 px-4 py-3 text-left whitespace-normal"
          >
            <span className="text-foreground text-base font-semibold">{t(`level_${key}`)}</span>
            <span className="text-muted-foreground text-sm font-normal">
              {t(`levelDesc_${key}`)}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {status === "failed" && <ErrorNotice>{t("levelFailed")}</ErrorNotice>}
      <output className="text-muted-foreground min-h-5 text-sm">
        {status === "saved" ? t(self ? "levelSavedSelf" : "levelSaved") : ""}
      </output>
    </section>
  );
}

function MealPicks({
  clientId,
  self,
  level,
  picks,
  onChange,
}: {
  clientId: string;
  self: boolean;
  level: NutritionLevel;
  picks: MealPick[];
  onChange: (picks: MealPick[]) => void;
}) {
  const t = useTranslations("CoachNutrition");
  const tUnits = useTranslations("Units");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<"invalid" | "failed" | "tooMany" | "removeFailed" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  async function addFromInput(input: FoodInput) {
    if (busy) return;
    const name = input.name?.trim();
    if (!name) {
      setError("invalid");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.clients[":clientId"].nutrition.picks.$post({
        param: { clientId },
        json: {
          name,
          kcal: input.kcal,
          proteinG: input.proteinG,
          carbsG: input.carbsG,
          fatG: input.fatG,
        },
      });
      if (res.status === 409) {
        setError("tooMany");
        return;
      }
      if (!res.ok) {
        setError("failed");
        return;
      }
      const pick = (await res.json()) as MealPick;
      onChange([...picks, pick]);
      setAdding(false);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove(pick: MealPick) {
    setError(null);
    onChange(picks.filter((p) => p.id !== pick.id));
    try {
      const res = await api.clients[":clientId"].nutrition.picks[":pickId"].$delete({
        param: { clientId, pickId: pick.id },
      });
      if (!res.ok && res.status !== 404) throw new Error("remove_failed");
    } catch {
      onChange(picks);
      setError("removeFailed");
    }
  }

  return (
    <section aria-labelledby="meal-picks-heading" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="meal-picks-heading" className="text-base font-semibold">
          {t("picksHeading")}
        </h3>
        <p className="text-muted-foreground text-sm">{t(self ? "picksHintSelf" : "picksHint")}</p>
      </div>
      {picks.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("picksEmpty")}</p>
      ) : (
        <ul className="bg-card divide-border flex flex-col divide-y rounded-xl border">
          {picks.map((pick) => (
            <li key={pick.id} className="flex items-center gap-3 py-1 pr-1 pl-4">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{pick.name}</span>
                {level !== "portions" && <MacroLine macros={pick} level={level} />}
              </span>
              {level !== "portions" && (
                <span className="shrink-0 text-sm font-semibold tabular-nums">
                  {formatEnergy(tUnits, pick.kcal)}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label={t("removePick", { name: pick.name })}
                onClick={() => void remove(pick)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error === "removeFailed" && <ErrorNotice>{t("removePickFailed")}</ErrorNotice>}
      <Button
        type="button"
        variant="outline"
        className="h-11 gap-2 self-start lg:h-10"
        onClick={() => {
          setError(null);
          setAdding(true);
        }}
      >
        <Plus className="size-4" aria-hidden="true" />
        {t("addPick")}
      </Button>
      <LogMealSheet
        open={adding}
        level={level}
        title={t("addPick")}
        description={t(self ? "picksHintSelf" : "picksHint")}
        requireName
        error={
          error === "invalid"
            ? t("pickInvalid")
            : error === "tooMany"
              ? t("pickTooMany")
              : error === "failed"
                ? t("pickFailed")
                : null
        }
        busy={busy}
        onOpenChange={(next) => {
          setAdding(next);
          if (!next && error !== "removeFailed") setError(null);
        }}
        onLog={(input) => void addFromInput(input)}
      />
    </section>
  );
}

/** The client's last 7 days: calories logged, or the day's check-in. */
function LastWeek({ clientId }: { clientId: string }) {
  const t = useTranslations("CoachNutrition");
  const tUnits = useTranslations("Units");
  const format = useFormatter();
  const [days, setDays] = useState<
    { localDate: string; kcal: number | null; checkIn: NutritionCheckInRecord | null }[] | null
  >(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const to = toLocalDateString();
    const dates = [to];
    while (dates.length < 7) dates.unshift(previousLocalDate(dates[0]!));
    const from = dates[0]!;
    void Promise.all([
      api.clients[":clientId"].nutrition.entries.$get({ param: { clientId }, query: { from, to } }),
      api.clients[":clientId"].nutrition["check-ins"].$get({
        param: { clientId },
        query: { from, to },
      }),
    ])
      .then(async ([entriesRes, checkInsRes]) => {
        if (!entriesRes.ok || !checkInsRes.ok) throw new Error("load_failed");
        const { entries } = await entriesRes.json();
        const { checkIns } = await checkInsRes.json();
        if (!active) return;
        setDays(
          dates.map((localDate) => {
            const day = entries.filter((entry) => entry.localDate === localDate);
            return {
              localDate,
              kcal: day.length > 0 ? sumMacros(day).kcal : null,
              checkIn: checkIns.find((row) => row.localDate === localDate) ?? null,
            };
          }),
        );
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [clientId]);

  if (failed) return <p className="text-muted-foreground text-sm">{t("weekFailed")}</p>;
  if (!days) return <LoadingState rows={1} />;
  const logged = days.filter((day) => day.kcal !== null || day.checkIn?.result).length;

  return (
    <section aria-labelledby="nutrition-week-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="nutrition-week-heading" className="text-base font-semibold">
          {t("weekHeading")}
        </h3>
        <span className="text-muted-foreground text-sm">{t("weekSummary", { days: logged })}</span>
      </div>
      <ol className="grid grid-cols-7 gap-1.5">
        {days.map((day) => {
          const date = utcDate(day.localDate);
          const result = day.checkIn?.result ?? null;
          const has = day.kcal !== null || result !== null;
          return (
            <li
              key={day.localDate}
              className={cn(
                "flex min-w-0 flex-col items-center gap-1 rounded-lg border px-1 py-2 text-center",
                has ? "bg-card" : "border-dashed",
              )}
            >
              <span className="text-muted-foreground text-sm">
                {format.dateTime(date, { weekday: "short", timeZone: "UTC" })}
              </span>
              <span
                className={cn(
                  "w-full truncate text-xs font-semibold tabular-nums sm:text-sm",
                  !has && "text-muted-foreground font-normal",
                )}
              >
                {day.kcal !== null ? (
                  <>
                    <span className="sm:hidden">{format.number(day.kcal)}</span>
                    <span className="hidden sm:inline">{formatEnergy(tUnits, day.kcal)}</span>
                  </>
                ) : result ? (
                  t(`weekCheckIn_${result}`)
                ) : (
                  <span aria-hidden="true">{t("weekNone")}</span>
                )}
              </span>
              {has && day.checkIn?.proteinHit && (
                <span className="text-primary w-full truncate text-xs leading-tight">
                  {t("weekProteinHit")}
                </span>
              )}
              {!has && <span className="sr-only">{t("weekEmpty")}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Coach (or solo) editor for the client's modular Fuel Menu (PRD §12.4). */
function CoachFuelMenu({
  clientId,
  self,
  level,
}: {
  clientId: string;
  self: boolean;
  level: NutritionLevel;
}) {
  const t = useTranslations("CoachNutrition");
  const tFuel = useTranslations("FuelMenu");
  const tUnits = useTranslations("Units");
  const [items, setItems] = useState<FuelMenuItemRecord[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (loadState !== "loading") return;
    let active = true;
    void api.clients[":clientId"].nutrition["fuel-menu"]
      .$get({ param: { clientId } })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setLoadState("failed");
        const body = await res.json();
        if (!active) return;
        setItems(body.items);
        setLoadState("ready");
      })
      .catch(() => active && setLoadState("failed"));
    return () => {
      active = false;
    };
  }, [clientId, loadState]);

  async function handlePick(input: FuelMenuItemInput): Promise<string | void> {
    setError(null);
    try {
      const res = await api.clients[":clientId"].nutrition["fuel-menu"].$post({
        param: { clientId },
        json: {
          slot: input.slot,
          dayType: input.dayType,
          name: input.name,
          kcal: input.kcal,
          proteinG: input.proteinG,
          carbsG: input.carbsG,
          fatG: input.fatG,
          prepNote: input.prepNote ?? null,
          recipeUrl: input.recipeUrl ?? null,
        },
      });
      if (res.status === 409) return tFuel("coachMenuFull");
      if (!res.ok) return tFuel("coachMenuAddFailed");
      const created = await res.json();
      setItems((prev) => [...prev, created]);
    } catch {
      return tFuel("coachMenuAddFailed");
    }
  }

  async function handleDelete(itemId: string) {
    setError(null);
    try {
      const res = await api.clients[":clientId"].nutrition["fuel-menu"][":itemId"].$delete({
        param: { clientId, itemId },
      });
      if (!res.ok) {
        setError(tFuel("coachMenuDeleteFailed"));
        return;
      }
      setItems((prev) => prev.filter((item) => item.id !== itemId));
    } catch {
      setError(tFuel("coachMenuDeleteFailed"));
    }
  }

  return (
    <section aria-labelledby="coach-fuel-menu-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h3 id="coach-fuel-menu-heading" className="text-base font-semibold">
            {tFuel(self ? "coachMenuHeadingSelf" : "coachMenuHeading")}
          </h3>
          <p className="text-muted-foreground text-sm">{tFuel("coachMenuHint")}</p>
        </div>
        {loadState === "ready" && (
          <Button
            type="button"
            variant="secondary"
            className="h-11 gap-1.5 rounded-full px-4 text-sm font-semibold lg:h-10"
            onClick={() => {
              setError(null);
              setPickerOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            {tFuel("addMeal")}
          </Button>
        )}
      </div>

      {error && <ErrorNotice>{error}</ErrorNotice>}

      {loadState === "loading" ? (
        <LoadingState rows={2} />
      ) : loadState === "failed" ? (
        <ErrorState
          title={t("loadFailedTitle")}
          description={t("loadFailedBody")}
          onRetry={() => setLoadState("loading")}
        />
      ) : items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{tFuel("coachMenuEmpty")}</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((item) => (
            <li
              key={item.id}
              className="bg-surface-raised flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="bg-primary/15 text-primary rounded-full px-2.5 py-0.5 text-sm font-semibold">
                    {tFuel(`slot_${item.slot}`)}
                  </span>
                  {item.dayType !== "any" && (
                    <span className="bg-surface text-muted-foreground rounded-full px-2.5 py-0.5 text-sm font-medium">
                      {tFuel(`dayType_${item.dayType}`)}
                    </span>
                  )}
                  <span className="truncate text-base font-semibold">{item.name}</span>
                </div>
                {level !== "check_in" && level !== "portions" && (
                  <div className="text-muted-foreground flex flex-wrap items-baseline gap-x-2 text-sm tabular-nums">
                    <span>{formatEnergy(tUnits, item.kcal)}</span>
                    <MacroLine macros={item} level={level} />
                  </div>
                )}
                {item.prepNote && (
                  <p className="text-muted-foreground mt-0.5 text-sm">{item.prepNote}</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-destructive size-11 shrink-0 rounded-full"
                aria-label={tFuel("removeMealLabel", { name: item.name })}
                onClick={() => void handleDelete(item.id)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <FuelMenuPickerSheet
        open={pickerOpen}
        level={level}
        onOpenChange={setPickerOpen}
        onPick={handlePick}
      />
    </section>
  );
}
