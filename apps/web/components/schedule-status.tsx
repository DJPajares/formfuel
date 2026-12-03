"use client";

import type { ScheduledStatus } from "@formfuel/shared";
import { Check, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** A scheduled workout's status in words (and an icon for done / in progress), never by color alone (§8.3). */
export function StatusLabel({ status }: { status: ScheduledStatus }) {
  const t = useTranslations("Schedule");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium",
        status === "done" && "text-success",
        status === "inProgress" && "text-primary",
        status === "missed" && "text-warning",
        (status === "today" || status === "upcoming") && "text-muted-foreground",
      )}
    >
      {status === "done" && <Check className="size-3.5" aria-hidden="true" />}
      {status === "inProgress" && <Play className="size-3.5" aria-hidden="true" />}
      {t(`status_${status}`)}
    </span>
  );
}
