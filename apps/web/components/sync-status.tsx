"use client";

import { Check, CloudOff, LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

export type SyncState = "synced" | "pending" | "offline";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Whether the browser reports a network connection (always true while rendering on the server). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

const ICONS = { synced: Check, pending: LoaderCircle, offline: CloudOff } as const;

/**
 * A calm sync indicator. Offline is not an error: writes are saved on the device and sync later
 * (PRD §20.1), so this never shows red or blocks anything.
 */
export function SyncStatus({ state, className }: { state: SyncState; className?: string }) {
  const t = useTranslations("Sync");
  const Icon = ICONS[state];
  return (
    <output
      className={cn(
        "text-muted-foreground flex max-w-full min-w-0 items-center gap-1.5 text-sm",
        className,
      )}
    >
      <Icon
        className={cn("size-3.5 shrink-0", state === "pending" && "motion-safe:animate-spin")}
        aria-hidden="true"
      />
      {state === "offline" ? (
        <>
          {/* One word on a phone, so the header keeps room for its title. */}
          <span aria-hidden="true" className="truncate md:hidden">
            {t("offlineShort")}
          </span>
          <span className="max-md:sr-only">{t("offline")}</span>
        </>
      ) : (
        <span className="truncate">{t(state)}</span>
      )}
    </output>
  );
}

/**
 * Shows "Offline" while the device has no connection. The live region stays mounted and only its
 * text changes, so screen readers announce going offline. `short` keeps the visible text to one
 * word for the phone header; the full sentence is still read out.
 */
export function OfflineStatus({ short, className }: { short?: boolean; className?: string }) {
  const t = useTranslations("Sync");
  const online = useOnline();
  return (
    <output className={cn("text-muted-foreground text-sm empty:hidden", className)}>
      {!online && (
        <span className="flex items-center gap-1.5">
          <CloudOff className="size-3.5 shrink-0" aria-hidden="true" />
          {short ? (
            <>
              <span aria-hidden="true">{t("offlineShort")}</span>
              <span className="sr-only">{t("offline")}</span>
            </>
          ) : (
            t("offline")
          )}
        </span>
      )}
    </output>
  );
}
