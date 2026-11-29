"use client";

import { CircleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Placeholder shapes while content loads. Pulses only when motion is allowed. */
export function LoadingState({ rows = 3 }: { rows?: number }) {
  const t = useTranslations("States");
  return (
    <div className="flex flex-col gap-3">
      <output className="sr-only">{t("loading")}</output>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="bg-surface-raised h-16 rounded-lg motion-safe:animate-pulse"
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

/** Something failed: says what happened and offers a retry. */
export function ErrorState({
  title,
  description,
  onRetry,
}: {
  title: string;
  description: string;
  onRetry?: () => void;
}) {
  const t = useTranslations("States");
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center" role="alert">
      <CircleAlert className="text-danger size-8" aria-hidden="true" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-muted-foreground max-w-prose text-base md:text-sm">{description}</p>
      {onRetry && (
        <Button variant="outline" className="h-11 w-full md:w-auto" onClick={onRetry}>
          {t("retry")}
        </Button>
      )}
    </div>
  );
}
