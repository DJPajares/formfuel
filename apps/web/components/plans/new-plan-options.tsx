"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import type { PlanSummary } from "@/lib/plan-types";

const OPTION_CLASS =
  "bg-background hover:bg-background focus-visible:ring-ring h-auto min-h-40 items-stretch justify-start font-normal whitespace-normal flex flex-col gap-3 rounded-3xl border p-4 text-left outline-none transition-[transform,border-color] duration-150 focus-visible:ring-3 motion-safe:hover:-translate-y-0.5 hover:border-primary disabled:pointer-events-none disabled:opacity-60";

/** Start blank or from a template (PRD §6.1): shared by the empty state and the New plan sheet. */
export function NewPlanOptions({
  templates,
  creating,
  onBlank,
  onTemplate,
  className,
}: {
  templates: PlanSummary[];
  /** "blank", a template id, or null while nothing is being created. */
  creating: string | null;
  onBlank: () => void;
  onTemplate: (id: string) => void;
  className?: string;
}) {
  const t = useTranslations("CoachPlans");
  return (
    <div className={cn("grid gap-3 md:grid-cols-2", className)}>
      <Button
        type="button"
        variant="ghost"
        className={cn(
          OPTION_CLASS,
          "border-border justify-end border-[1.5px] border-dashed bg-transparent",
        )}
        disabled={creating !== null}
        onClick={onBlank}
      >
        <span className="bg-primary text-primary-foreground mb-auto flex size-12 items-center justify-center rounded-2xl shadow-lg">
          <Plus className="size-6" aria-hidden="true" />
        </span>
        <span className="text-lg font-bold">
          {creating === "blank" ? t("creating") : t("blankTitle")}
        </span>
        <span className="text-muted-foreground text-sm">{t("blankBody")}</span>
      </Button>
      {templates.map((template) => (
        <Button
          key={template.id}
          type="button"
          variant="ghost"
          className={OPTION_CLASS}
          disabled={creating !== null}
          onClick={() => onTemplate(template.id)}
        >
          <span className="flex items-start justify-between gap-2">
            <span className="text-base font-bold">{template.title}</span>
            {template.weeklyTarget !== null && (
              <span className="bg-surface-raised shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-semibold">
                {t("perWeek", { count: template.weeklyTarget })}
              </span>
            )}
          </span>
          <span className="flex gap-1.5" aria-hidden="true">
            {template.days.slice(0, 4).map((day, index) => (
              <span
                // oxlint-disable-next-line react/no-array-index-key -- read-only rotation order
                key={index}
                className="bg-surface-raised flex min-w-0 flex-1 flex-col gap-1 rounded-xl p-2"
              >
                <span className="text-muted-foreground font-mono text-[11px] font-bold">
                  {t("dayLabel", { n: index + 1 })}
                </span>
                <span className="truncate text-xs font-semibold">
                  {day.title || t("untitledDay")}
                </span>
              </span>
            ))}
          </span>
          <span className="text-muted-foreground text-sm">
            {t("cardMeta", { days: template.days.length })}
          </span>
          <span className="text-primary mt-auto text-sm font-semibold">
            {creating === template.id ? t("usingTemplate") : t("useTemplate")}
          </span>
        </Button>
      ))}
    </div>
  );
}
