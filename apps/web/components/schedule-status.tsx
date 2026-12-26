"use client";

import type { ScheduledStatus } from "@formfuel/shared";
import { Check, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useShortDate } from "@/lib/short-date";
import { cn } from "@/lib/utils";

/** A scheduled workout's status in words (and an icon for done / in progress), never by color alone (§8.3). */
export function StatusLabel({
  status,
  movedFrom,
  className,
}: {
  status: ScheduledStatus;
  /** The date it was planned on, when the client moved it: it says so after the status. */
  movedFrom?: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations("Schedule");
  const shortDate = useShortDate();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-sm font-medium",
        status === "done" && "text-success",
        status === "inProgress" && "text-primary",
        status === "missed" && "text-warning",
        (status === "today" || status === "upcoming") && "text-muted-foreground",
        className,
      )}
    >
      {status === "done" && <Check className="size-3.5" aria-hidden="true" />}
      {status === "inProgress" && <Play className="size-3.5" aria-hidden="true" />}
      {movedFrom
        ? t("statusMoved", {
            upcoming: status === "upcoming" ? "yes" : "no",
            status: t(`status_${status}`),
            date: shortDate(movedFrom),
          })
        : t(`status_${status}`)}
    </span>
  );
}
