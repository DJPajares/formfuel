"use client";

import { CHECK_IN_RESULTS, type CheckInResult, previousLocalDate } from "@formfuel/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SyncStatus, type SyncState, useOnline } from "@/components/sync-status";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { db } from "@/lib/offline/db";
import { checkInOn, refreshCheckIns, saveCheckIn } from "@/lib/offline/food";
import { cn } from "@/lib/utils";

const OPTION =
  "border-border bg-surface-raised/40 text-muted-foreground hover:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/15 aria-pressed:text-foreground h-14 min-w-0 px-2 text-base lg:h-11";

/**
 * The check-in level (PRD §12.3): one tap for how eating went today, and one for protein. Saved
 * on the device first and synced later, like the food log.
 */
export function NutritionCheckIn({ clientId, localDate }: { clientId: string; localDate: string }) {
  const t = useTranslations("Nutrition");
  const online = useOnline();
  const pending = useLiveQuery(() => db.outbox.where({ clientId }).count(), [clientId]) ?? 0;
  const syncState: SyncState = !online ? "offline" : pending > 0 ? "pending" : "synced";
  const checkIn = useLiveQuery(() => checkInOn(clientId, localDate), [clientId, localDate]);
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    if (!online) return;
    const refresh = () => {
      if (document.visibilityState === "visible") {
        void refreshCheckIns(clientId, [previousLocalDate(localDate), localDate]);
      }
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [clientId, localDate, online]);

  function answer(change: { result?: CheckInResult | null; proteinHit?: boolean | null }) {
    void saveCheckIn(clientId, localDate, change);
    setSaved((n) => n + 1);
  }

  const proteinHit = checkIn?.proteinHit === true;

  return (
    <section
      aria-labelledby="check-in-heading"
      className="bg-card flex flex-col gap-4 rounded-xl border p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 id="check-in-heading" className="text-lg font-semibold">
            {t("checkInTitle")}
          </h2>
          <p className="text-muted-foreground max-w-prose text-sm">{t("checkInBody")}</p>
        </div>
        <SyncStatus state={syncState} />
      </div>
      <ToggleGroup
        aria-label={t("checkInLabel")}
        value={checkIn?.result ? [checkIn.result] : []}
        onValueChange={(value) => {
          const next = (value[0] as CheckInResult | undefined) ?? null;
          answer({ result: next });
        }}
        className="grid w-full grid-cols-3 gap-2"
      >
        {CHECK_IN_RESULTS.map((result) => (
          <ToggleGroupItem key={result} value={result} variant="outline" className={OPTION}>
            {t(`checkIn_${result}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Toggle
        variant="outline"
        pressed={proteinHit}
        onPressedChange={(pressed) => answer({ proteinHit: pressed ? true : null })}
        className={cn(OPTION, "w-full gap-2")}
      >
        <Check
          className={cn("size-5", proteinHit ? "text-primary" : "opacity-40")}
          aria-hidden="true"
        />
        {t("checkInProtein")}
      </Toggle>
      {/* One persistent live region; the trailing no-break space alternates so a repeat is announced. */}
      <output className="text-muted-foreground min-h-5 text-sm">
        {saved > 0 ? `${t("checkInSaved")}${saved % 2 === 0 ? "\u00a0" : ""}` : ""}
      </output>
    </section>
  );
}
