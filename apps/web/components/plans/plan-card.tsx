"use client";

import { Ellipsis, LayoutTemplate, Link2, RefreshCw, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "cn";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PlanSummary } from "@/lib/plan-types";

/** Days drawn on a card before the rest fold into "+N". */
const MAX_DAYS_SHOWN = 4;
/** Exercise bars drawn per day; a longer day still reads as "full". */
const MAX_BARS = 8;

/** The average estimated session, rounded to 5 minutes (PRD §8.1), or null with no exercises. */
function typicalMinutes(plan: PlanSummary): number | null {
  const filled = plan.days.filter((d) => d.exerciseCount > 0);
  if (filled.length === 0) return null;
  const average = filled.reduce((sum, d) => sum + d.estimatedMinutes, 0) / filled.length;
  return Math.max(5, Math.round(average / 5) * 5);
}

export interface PlanCardProps {
  plan: PlanSummary;
  now: Date;
  /** The name shown for an assignee: "You" for the coach, else their name. */
  nameOf: (assignee: PlanSummary["assignees"][number]) => string;
  /** The client being matched to a plan from the nudge, if any. */
  pickForName: string | null;
  busy: boolean;
  onAssign: () => void;
  onUseTemplate: () => void;
  onSaveTemplate: () => void;
  onDelete: () => void;
}

/** One plan in the coach's library: its rotation, tags, who trains on it, and its actions. */
export function PlanCard({
  plan,
  now,
  nameOf,
  pickForName,
  busy,
  onAssign,
  onUseTemplate,
  onSaveTemplate,
  onDelete,
}: PlanCardProps) {
  const t = useTranslations("CoachPlans");
  const format = useFormatter();
  const titleId = `plan-${plan.id}`;
  const shownDays = plan.days.slice(0, MAX_DAYS_SHOWN);
  const hiddenDays = plan.days.length - shownDays.length;
  const minutes = typicalMinutes(plan);
  const names = plan.assignees.map(nameOf);
  const visible = plan.assignees.slice(0, 3);
  const extra = plan.assignees.length - visible.length;
  const who =
    names.length <= 1
      ? (names[0] ?? "")
      : names.length === 2
        ? t("whoTwo", { first: names[0] ?? "", second: names[1] ?? "" })
        : t("whoMore", { first: names[0] ?? "", second: names[1] ?? "", count: names.length - 2 });
  const dayTitles = plan.days.map((d) => d.title || t("untitledDay"));

  return (
    <li
      aria-labelledby={titleId}
      className={cn(
        "bg-card relative flex flex-col gap-3.5 rounded-3xl border p-4 transition-[transform,border-color,box-shadow] duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-lg md:p-5",
        plan.assignees.length > 0 ? "border-primary/35" : "hover:border-foreground/20",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="text-lg leading-tight font-bold tracking-tight">
            <Link
              href={`/coach/plans/${plan.id}`}
              className="hover:text-primary rounded-md outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
            >
              {plan.title}
            </Link>
          </h3>
          <p className="text-muted-foreground mt-1 text-sm">
            {plan.isTemplate
              ? t("cardMeta", { days: plan.days.length })
              : t("cardMetaEdited", {
                  days: plan.days.length,
                  when: format.relativeTime(new Date(plan.updatedAt), now),
                })}
          </p>
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground relative z-10 -mt-1 -mr-1 size-11 shrink-0 rounded-xl lg:size-9"
                aria-label={t("moreActions", { title: plan.title })}
              />
            }
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5">
            {!plan.isTemplate && (
              <>
                <DropdownMenuItem
                  className="h-11 gap-3 rounded-xl px-3 text-base lg:h-10 lg:text-sm"
                  onClick={onAssign}
                >
                  <UserPlus aria-hidden="true" />
                  {t("menuAssign")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="h-11 gap-3 rounded-xl px-3 text-base lg:h-10 lg:text-sm"
                  disabled={busy}
                  onClick={onSaveTemplate}
                >
                  <LayoutTemplate aria-hidden="true" />
                  {t("menuSaveTemplate")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              variant="destructive"
              className="h-11 gap-3 rounded-xl px-3 text-base lg:h-10 lg:text-sm"
              onClick={onDelete}
            >
              <Trash2 aria-hidden="true" />
              {t("menuDelete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <p className="sr-only">
        {t("rotationLabel", { days: plan.days.length, titles: dayTitles.join(", ") })}
      </p>
      <div aria-hidden="true" className="flex gap-1.5">
        {shownDays.map((day, index) => (
          <span
            // Days have no id in the summary; their order is the rotation itself.
            // oxlint-disable-next-line react/no-array-index-key -- read-only, never reordered here
            key={index}
            className="bg-surface-raised flex min-w-0 flex-1 flex-col gap-1.5 rounded-xl p-2.5"
          >
            <span className="text-muted-foreground font-mono text-[11px] font-bold tracking-wider">
              {t("dayLabel", { n: index + 1 })}
            </span>
            <span className="truncate text-[13px] font-semibold">
              {day.title || t("untitledDay")}
            </span>
            <span className="flex h-4 items-end gap-0.5">
              {Array.from({ length: Math.min(day.exerciseCount, MAX_BARS) }, (_, bar) => (
                <i
                  key={bar}
                  className="bg-primary/85 w-1.5 rounded-sm"
                  style={{ height: `${16 - (bar % 3) * 3}px` }}
                />
              ))}
            </span>
          </span>
        ))}
        {hiddenDays > 0 && (
          <span className="bg-surface-raised text-muted-foreground flex w-11 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold">
            {t("moreDays", { count: hiddenDays })}
          </span>
        )}
        <span className="border-border text-muted-foreground flex w-8 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-dashed">
          <RefreshCw className="size-4" aria-hidden="true" />
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {plan.weeklyTarget !== null && (
          <span className="bg-surface-raised inline-flex h-7 items-center rounded-full px-2.5 font-mono text-xs font-semibold">
            {t("perWeek", { count: plan.weeklyTarget })}
          </span>
        )}
        {minutes !== null && (
          <span className="bg-surface-raised inline-flex h-7 items-center rounded-full px-2.5 font-mono text-xs font-semibold">
            {t("minutes", { minutes })}
          </span>
        )}
        {plan.supersetCount > 0 && (
          <span className="bg-set-working/15 text-set-working inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold">
            <Link2 className="size-3.5" aria-hidden="true" />
            {t("supersets", { count: plan.supersetCount })}
          </span>
        )}
        {plan.isTemplate && (
          <span className="bg-primary/10 text-primary inline-flex h-7 items-center rounded-full px-2.5 text-xs font-semibold">
            {t("templateBadge")}
          </span>
        )}
      </div>

      <div className="relative z-10 mt-auto flex items-center gap-2.5 border-t pt-3">
        {plan.assignees.length > 0 ? (
          <>
            <span className="flex" aria-hidden="true">
              {visible.map((a, i) => (
                <PlanAvatar
                  key={a.id}
                  id={a.id}
                  name={a.displayName || nameOf(a)}
                  isSelf={a.isSelf}
                  className={i > 0 ? "-ml-2" : undefined}
                />
              ))}
              {extra > 0 && (
                <span className="bg-surface-raised border-card -ml-2 flex size-8 items-center justify-center rounded-full border-2 font-mono text-xs font-bold">
                  {t("moreDays", { count: extra })}
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{who}</span>
          </>
        ) : (
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
            {plan.isTemplate ? t("readyToReuse") : t("notAssigned")}
          </span>
        )}
        {plan.isTemplate ? (
          <Button
            type="button"
            variant="secondary"
            className="bg-primary/10 text-primary hover:bg-primary/15 h-11 rounded-xl px-3.5 font-semibold lg:h-9"
            focusableWhenDisabled
            disabled={busy}
            aria-label={t("useTemplateLabel", { title: plan.title })}
            onClick={onUseTemplate}
          >
            {busy ? t("usingTemplate") : t("useTemplate")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            className={cn(
              "h-11 rounded-xl px-3.5 font-semibold lg:h-9",
              pickForName
                ? "bg-warning/15 text-warning hover:bg-warning/20"
                : "bg-primary/10 text-primary hover:bg-primary/15",
            )}
            aria-label={pickForName ? undefined : t("assignLabel", { title: plan.title })}
            onClick={onAssign}
          >
            {pickForName ? t("giveTo", { name: pickForName }) : t("assign")}
          </Button>
        )}
      </div>
    </li>
  );
}
