"use client";

import { type DayType, type NutritionMacros, toLocalDateString } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorNotice } from "@/components/error-notice";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

interface MacroStrings {
  kcal: string;
  proteinG: string;
  carbsG: string;
  fatG: string;
}

const EMPTY_MACROS: MacroStrings = { kcal: "", proteinG: "", carbsG: "", fatG: "" };

function toStrings(macros: NutritionMacros | null): MacroStrings {
  if (!macros) return EMPTY_MACROS;
  return {
    kcal: String(macros.kcal),
    proteinG: String(macros.proteinG),
    carbsG: String(macros.carbsG),
    fatG: String(macros.fatG),
  };
}

function isBlank(m: MacroStrings): boolean {
  return !m.kcal.trim() && !m.proteinG.trim() && !m.carbsG.trim() && !m.fatG.trim();
}

function parseStrictNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseMacros(m: MacroStrings): NutritionMacros | "blank" | "invalid" {
  if (isBlank(m)) return "blank";
  const kcal = parseStrictNumber(m.kcal);
  const proteinG = parseStrictNumber(m.proteinG);
  const carbsG = parseStrictNumber(m.carbsG);
  const fatG = parseStrictNumber(m.fatG);
  if (
    kcal === null ||
    !Number.isInteger(kcal) ||
    proteinG === null ||
    carbsG === null ||
    fatG === null ||
    kcal < 0 ||
    kcal > 20000 ||
    proteinG < 0 ||
    proteinG > 2000 ||
    carbsG < 0 ||
    carbsG > 2000 ||
    fatG < 0 ||
    fatG > 2000
  ) {
    return "invalid";
  }
  return { kcal, proteinG, carbsG, fatG };
}

interface NutritionTargetsResponse {
  date: string;
  hasWorkout: boolean;
  dayType: DayType;
  training: (NutritionMacros & { id: string; effectiveFrom: string }) | null;
  rest: (NutritionMacros & { id: string; effectiveFrom: string }) | null;
}

/** Coach editor for a client's training-day and rest-day calorie and macro targets. */
export function NutritionTargetForm({ clientId }: { clientId: string }) {
  const t = useTranslations("CoachNutrition");
  const [today] = useState(() => toLocalDateString());
  const [loadState, setLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [todayDayType, setTodayDayType] = useState<DayType>("rest");
  const [training, setTraining] = useState<MacroStrings>(EMPTY_MACROS);
  const [rest, setRest] = useState<MacroStrings>(EMPTY_MACROS);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "invalid" | "failed">(
    "idle",
  );

  useEffect(() => {
    if (loadState !== "loading") return;
    let active = true;
    void api.clients[":clientId"].nutrition.targets
      .$get({
        param: { clientId },
        query: { date: today },
      })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) return setLoadState("failed");
        const body = (await res.json()) as NutritionTargetsResponse;
        if (!active) return;
        setTodayDayType(body.dayType);
        setTraining(toStrings(body.training));
        setRest(toStrings(body.rest));
        setSaveState("idle");
        setLoadState("ready");
      })
      .catch(() => {
        if (active) setLoadState("failed");
      });
    return () => {
      active = false;
    };
  }, [clientId, loadState, today]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedTraining = parseMacros(training);
    const parsedRest = parseMacros(rest);
    if (
      parsedTraining === "invalid" ||
      parsedRest === "invalid" ||
      (parsedTraining === "blank" && parsedRest === "blank")
    ) {
      setSaveState("invalid");
      return;
    }

    setSaveState("saving");
    try {
      const res = await api.clients[":clientId"].nutrition.targets.$put({
        param: { clientId },
        json: {
          effectiveFrom: today,
          ...(parsedTraining !== "blank" ? { training: parsedTraining } : {}),
          ...(parsedRest !== "blank" ? { rest: parsedRest } : {}),
        },
      });
      if (!res.ok) {
        setSaveState("failed");
        return;
      }
      const body = (await res.json()) as NutritionTargetsResponse;
      setTodayDayType(body.dayType);
      setTraining(toStrings(body.training));
      setRest(toStrings(body.rest));
      setSaveState("saved");
    } catch {
      setSaveState("failed");
    }
  }

  if (loadState === "loading") return <LoadingState rows={2} />;
  if (loadState === "failed") {
    return (
      <ErrorState
        title={t("loadFailedTitle")}
        description={t("loadFailedBody")}
        onRetry={() => setLoadState("loading")}
      />
    );
  }

  const busy = saveState === "saving";

  return (
    <form className="@container flex flex-col gap-5" onSubmit={save}>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">{t("heading")}</h3>
        <p className="text-muted-foreground text-sm">
          {t("todayStatus", { dayType: t(`dayType_${todayDayType}`) })}
        </p>
      </div>

      {saveState === "invalid" && <ErrorNotice>{t("invalidInput")}</ErrorNotice>}
      {saveState === "failed" && <ErrorNotice>{t("saveFailed")}</ErrorNotice>}

      <div className="grid gap-4 @[40rem]:grid-cols-2">
        {(
          [
            { key: "training", values: training, setValues: setTraining },
            { key: "rest", values: rest, setValues: setRest },
          ] as const
        ).map(({ key, values, setValues }) => (
          <div key={key} className="bg-card rounded-xl border p-4">
            <fieldset className="flex flex-col gap-3" disabled={busy}>
              <legend className="mb-3 text-base font-semibold">{t(`${key}Title`)}</legend>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${clientId}-${key}-kcal`}>{t("kcalLabel")}</Label>
                <Input
                  id={`${clientId}-${key}-kcal`}
                  type="text"
                  inputMode="numeric"
                  placeholder={t("kcalPlaceholder")}
                  className="h-11 text-base tabular-nums lg:h-10 lg:text-sm"
                  value={values.kcal}
                  onChange={(event) => {
                    setSaveState("idle");
                    setValues((prev) => ({ ...prev, kcal: event.target.value }));
                  }}
                />
              </div>

              <div className="grid grid-cols-3 items-end gap-2">
                {(
                  [
                    { field: "proteinG", label: "proteinLabel" },
                    { field: "carbsG", label: "carbsLabel" },
                    { field: "fatG", label: "fatLabel" },
                  ] as const
                ).map(({ field, label }) => (
                  <div key={field} className="flex flex-col gap-1.5">
                    <Label htmlFor={`${clientId}-${key}-${field}`}>{t(label)}</Label>
                    <Input
                      id={`${clientId}-${key}-${field}`}
                      type="text"
                      inputMode="decimal"
                      placeholder={t("gramsPlaceholder")}
                      className="h-11 text-base tabular-nums lg:h-10 lg:text-sm"
                      value={values[field]}
                      onChange={(event) => {
                        setSaveState("idle");
                        setValues((prev) => ({ ...prev, [field]: event.target.value }));
                      }}
                    />
                  </div>
                ))}
              </div>
            </fieldset>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          size="lg"
          className="h-11 w-full md:w-auto"
          focusableWhenDisabled
          disabled={busy}
        >
          {busy ? t("saving") : t("save")}
        </Button>
        {saveState === "saved" && (
          <output className="text-muted-foreground text-sm">{t("saved")}</output>
        )}
      </div>
    </form>
  );
}
