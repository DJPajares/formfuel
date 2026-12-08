"use client";

import { isMuscle } from "@formfuel/shared";
import { ChevronLeft, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { AvailableAtLine } from "@/components/available-at";
import { EmptyState } from "@/components/empty-state";
import { useMe } from "@/components/me-provider";
import { LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAvailabilityRows } from "@/lib/offline/availability";

type Filter = "all" | "unset";

/**
 * Profile › Exercise availability: every exercise in the client's plans and history, with where
 * they can do it, editable any time (not only mid-workout). Reads the device's copy, so it opens
 * offline once loaded.
 */
export function ExerciseAvailabilityList() {
  const { state } = useMe();
  const clientId = state.kind === "ready" ? state.me.id : null;
  const t = useTranslations("AvailableAt");
  const tMuscle = useTranslations("Muscles");
  const format = useFormatter();
  const rows = useAvailabilityRows(clientId);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const named = (rows ?? [])
    .filter((row): row is typeof row & { name: string } => row.name !== null)
    .toSorted((a, b) => a.name.localeCompare(b.name));
  const unsetCount = named.filter((row) => row.text === "").length;
  const needle = query.trim().toLocaleLowerCase();
  const shown = named.filter(
    (row) =>
      (filter === "all" || row.text === "") &&
      (!needle || row.name.toLocaleLowerCase().includes(needle)),
  );

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link
          href="/profile"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring -ml-1 flex min-h-11 w-fit items-center gap-1 rounded-md px-1 text-base outline-none focus-visible:ring-3 md:text-sm"
        >
          <ChevronLeft className="size-5" aria-hidden="true" />
          {t("backToProfile")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t("pageTitle")}</h1>
        <p className="text-muted-foreground">{t("pageDescription")}</p>
      </div>

      {!clientId || rows === undefined ? (
        <LoadingState rows={4} />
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

          {shown.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center">
              {filter === "unset" && !needle ? t("allSet") : t("noMatch")}
            </p>
          ) : (
            <ul aria-label={t("pageTitle")} className="flex flex-col gap-2">
              {shown.map((row) => (
                <li
                  key={row.exerciseId}
                  className="bg-surface flex flex-col gap-0.5 rounded-xl border px-4 py-3"
                >
                  <span className="text-base font-semibold md:text-sm">{row.name}</span>
                  {row.primaryMuscles.length > 0 && (
                    <span className="text-muted-foreground text-sm">
                      {format.list(
                        row.primaryMuscles.map((muscle) =>
                          isMuscle(muscle) ? tMuscle(muscle) : muscle,
                        ),
                      )}
                    </span>
                  )}
                  <AvailableAtLine
                    clientId={clientId}
                    exercise={{
                      id: row.exerciseId,
                      name: row.name,
                      primaryMuscles: row.primaryMuscles,
                    }}
                    text={row.text}
                    className="min-h-11"
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** On Profile: the way into the "Available at" list. */
export function ExerciseAvailabilityLink() {
  const t = useTranslations("AvailableAt");
  return (
    <Link
      href="/profile/exercises"
      className="bg-surface hover:bg-surface-raised focus-visible:ring-ring flex min-h-16 items-center gap-3 rounded-xl border px-4 py-3 outline-none focus-visible:ring-3"
    >
      <span className="bg-surface-raised text-primary grid size-10 shrink-0 place-items-center rounded-full">
        <MapPin className="size-5" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{t("pageTitle")}</span>
        <span className="text-muted-foreground text-sm">{t("linkDescription")}</span>
      </span>
    </Link>
  );
}
