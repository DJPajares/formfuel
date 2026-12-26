"use client";

import { type GymRecord, type GymSets, isMuscle, isUnset, setGym } from "@formfuel/shared";
import { Check, ChevronLeft, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { GymChips } from "@/components/available-at";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Toggle } from "@/components/ui/toggle";
import {
  type AvailabilityExercise,
  saveExerciseGyms,
  useAvailability,
  useAvailabilityRows,
} from "@/lib/offline/availability";
import { cn } from "@/lib/utils";

type Filter = "all" | "unset";

/** Tablet and desktop: one column per gym, one row per exercise. */
function AvailabilityGrid({
  gyms,
  rows,
  byExercise,
  onChange,
  statusLine,
}: {
  statusLine: (sets: GymSets | undefined, muscles: string) => string;
  gyms: readonly GymRecord[];
  rows: { exercise: AvailabilityExercise; muscles: string }[];
  byExercise: ReadonlyMap<string, GymSets>;
  onChange: (exercise: AvailabilityExercise, next: GymSets) => void;
}) {
  const t = useTranslations("AvailableAt");
  const allIds = gyms.map((gym) => gym.id);
  return (
    <div className="bg-card hidden overflow-x-auto rounded-2xl border md:block">
      <table className="w-full border-collapse">
        <caption className="sr-only">{t("pageTitle")}</caption>
        <thead>
          <tr className="bg-surface-raised">
            <th
              scope="col"
              className="text-muted-foreground px-4 py-3 text-left text-sm font-medium"
            >
              {t("exerciseColumn")}
            </th>
            {gyms.map((gym) => (
              <th
                key={gym.id}
                scope="col"
                className="text-muted-foreground max-w-36 px-2 py-3 text-center text-sm font-medium"
              >
                <span className="line-clamp-2 break-words">{gym.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ exercise, muscles }) => {
            const sets = byExercise.get(exercise.id);
            return (
              <tr key={exercise.id} className="border-t">
                <th scope="row" className="px-4 py-2.5 text-left font-medium">
                  {exercise.name}
                  <span
                    className={cn(
                      "block text-xs font-normal",
                      isUnset(sets) ? "text-warning" : "text-muted-foreground",
                    )}
                  >
                    {statusLine(sets, muscles)}
                  </span>
                </th>
                {gyms.map((gym) => {
                  const on = sets?.gymIds.includes(gym.id) ?? false;
                  return (
                    <td key={gym.id} className="px-2 py-1.5 text-center">
                      <Toggle
                        variant="outline"
                        pressed={on}
                        aria-label={t("cellLabel", { name: exercise.name, gym: gym.name })}
                        onPressedChange={(pressed) =>
                          onChange(exercise, setGym(sets, gym.id, pressed, allIds))
                        }
                        className="aria-pressed:bg-primary aria-pressed:border-primary aria-pressed:text-primary-foreground size-11 rounded-xl lg:size-10"
                      >
                        {on && <Check className="size-5" aria-hidden="true" />}
                      </Toggle>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Settings › Exercise availability: every exercise in the client's plans and history, with the
 * gyms that have it, editable any time (not only mid-workout). Reads the device's copy, so it
 * opens offline once loaded.
 */
export function ExerciseAvailabilityList() {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const t = useTranslations("AvailableAt");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const rows = useAvailabilityRows(clientId);
  const availability = useAvailability(clientId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [failed, setFailed] = useState(false);

  const byExercise = availability?.byExercise ?? new Map<string, GymSets>();
  const gyms = availability?.gyms ?? [];
  const named = (rows ?? [])
    .filter((row): row is typeof row & { name: string } => row.name !== null)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const unsetCount = named.filter((row) => isUnset(byExercise.get(row.exerciseId))).length;
  const needle = query.trim().toLocaleLowerCase();
  const shown = named
    .filter(
      (row) =>
        (filter === "all" || isUnset(byExercise.get(row.exerciseId))) &&
        (!needle || row.name.toLocaleLowerCase().includes(needle)),
    )
    .map((row) => ({
      exercise: { id: row.exerciseId, name: row.name, primaryMuscles: row.primaryMuscles },
      muscles: format.list(
        row.primaryMuscles.map((muscle) => (isMuscle(muscle) ? tMuscle(muscle) : muscle)),
      ),
    }));

  /** "Not set", "Not at Home" when no gym is known to have it, otherwise its muscles. */
  function statusLine(sets: GymSets | undefined, muscles: string) {
    if (isUnset(sets)) return t("notSet");
    if (sets && sets.gymIds.length === 0) {
      const no = gyms.filter((gym) => sets.notGymIds.includes(gym.id)).map((gym) => gym.name);
      if (no.length > 0) return t("notAt", { gyms: format.list(no, { type: "unit" }) });
    }
    return muscles;
  }

  function change(exercise: AvailabilityExercise, next: GymSets) {
    if (!clientId) return;
    setFailed(false);
    // The device's store couldn't be written (private mode, storage full).
    saveExerciseGyms(clientId, exercise, next).catch(() => setFailed(true));
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link
          href="/settings"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 flex min-h-11 w-fit items-center gap-1 rounded-md px-1 text-base outline-none focus-visible:ring-3 md:text-sm"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          {t("backToSettings")}
        </Link>
        <PageHeader title={t("pageTitle")} description={t("pageDescription")} account={false} />
      </div>

      {!clientId || rows === undefined || availability === undefined ? (
        <LoadingState rows={4} />
      ) : gyms.length === 0 ? (
        <EmptyState
          icon={MapPin}
          title={t("noGymsTitle")}
          description={t("noGymsBody")}
          action={
            <Link href="/settings#gyms" className={cn(buttonVariants(), "h-11 rounded-full px-5")}>
              {t("addGyms")}
            </Link>
          }
        />
      ) : named.length === 0 ? (
        <EmptyState icon={MapPin} title={t("emptyTitle")} description={t("emptyBody")} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchLabel")}
                className="bg-surface h-11 rounded-full pl-10 text-base lg:h-10 lg:text-sm"
              />
            </div>
            <fieldset className="flex items-center gap-1.5 border-0 p-0">
              <legend className="sr-only">{t("filterLabel")}</legend>
              {(
                [
                  { id: "all", label: t("filterAll", { count: named.length }) },
                  { id: "unset", label: t("filterUnset", { count: unsetCount }) },
                ] as const
              ).map((item) => (
                <Button
                  key={item.id}
                  type="button"
                  variant={filter === item.id ? "default" : "outline"}
                  aria-pressed={filter === item.id}
                  className="h-11 rounded-full px-4 text-sm font-semibold lg:h-9"
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </fieldset>
          </div>

          {failed && (
            <p role="alert" className="text-danger text-sm">
              {t("saveFailed")}
            </p>
          )}

          {shown.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center">
              {filter === "unset" && !needle ? t("allSet") : t("noMatch")}
            </p>
          ) : (
            <>
              <ul aria-label={t("pageTitle")} className="flex flex-col gap-2 md:hidden">
                {shown.map(({ exercise, muscles }) => {
                  const sets = byExercise.get(exercise.id);
                  return (
                    <li
                      key={exercise.id}
                      className="bg-surface flex flex-col gap-2.5 rounded-2xl border px-4 py-3"
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 text-base font-semibold">{exercise.name}</span>
                        <span
                          className={cn(
                            "shrink-0 text-xs",
                            isUnset(sets) ? "text-warning" : "text-muted-foreground",
                          )}
                        >
                          {statusLine(sets, muscles)}
                        </span>
                      </div>
                      <GymChips
                        gyms={gyms}
                        sets={sets}
                        exerciseName={exercise.name}
                        onChange={(next) => change(exercise, next)}
                      />
                    </li>
                  );
                })}
              </ul>
              <AvailabilityGrid
                gyms={gyms}
                rows={shown}
                byExercise={byExercise}
                onChange={change}
                statusLine={statusLine}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
