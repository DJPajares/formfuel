"use client";

import { typicalSessionMinutes } from "@formfuel/shared";
import { CalendarPlus, Copy, Ellipsis, Trash2 } from "lucide-react";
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

export interface PlanCardProps {
  plan: PlanSummary;
  now: Date;
  /** The name shown for an assignee: "You" for the coach, else their name. */
  nameOf: (assignee: PlanSummary["assignees"][number]) => string;
  /** The client being matched to a plan from the nudge, if any. */
  pickForName: string | null;
  busy: boolean;
  onAssign: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** One plan in the coach's library: its workouts, how often and how long, and who uses it. */
export function PlanCard({
  plan,
  now,
  nameOf,
  pickForName,
  busy,
  onAssign,
  onDuplicate,
  onDelete,
}: PlanCardProps) {
  const t = useTranslations("CoachPlans");
  const format = useFormatter();
  const titleId = `plan-${plan.id}`;
  const minutes = typicalSessionMinutes(plan.days);
  const names = plan.assignees.map(nameOf);
  const visible = plan.assignees.slice(0, 3);
  const extra = plan.assignees.length - visible.length;
  const who =
    names.length <= 1
      ? (names[0] ?? "")
      : names.length === 2
        ? t("whoTwo", { first: names[0] ?? "", second: names[1] ?? "" })
        : t("whoMore", { first: names[0] ?? "", second: names[1] ?? "", count: names.length - 2 });
  const workouts = plan.days.map((d) => d.title || t("untitledDay"));

  return (
    <li
      aria-labelledby={titleId}
      className="bg-card hover:border-foreground/20 relative flex min-w-0 flex-col gap-3 rounded-2xl border p-4 transition-colors md:p-5"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className="text-lg leading-tight font-bold tracking-tight">
            <Link
              href={`/coach/plans/${plan.id}`}
              className="hover:text-primary rounded-md outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
            >
              {plan.title}
            </Link>
          </h3>
          <p className="text-muted-foreground mt-1 text-sm">
            {t("cardMetaEdited", {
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
                className="text-muted-foreground relative z-10 -mt-1.5 -mr-2 size-11 shrink-0 rounded-xl lg:size-9"
                aria-label={t("moreActions", { title: plan.title })}
              />
            }
          >
            <Ellipsis className="size-5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 rounded-2xl p-1.5">
            <DropdownMenuItem
              className="h-11 gap-3 rounded-xl px-3 text-base lg:h-10 lg:text-sm"
              disabled={busy}
              onClick={onDuplicate}
            >
              <Copy aria-hidden="true" />
              {t("menuDuplicate")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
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

      {workouts.length > 0 && (
        <p className="text-foreground/85 line-clamp-2 text-sm leading-relaxed">
          {format.list(workouts, { type: "unit", style: "short" })}
        </p>
      )}

      {(plan.weeklyTarget !== null || minutes !== null) && (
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
        </div>
      )}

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
                  {t("moreAssignees", { count: extra })}
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{who}</span>
          </>
        ) : (
          <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm">
            {t("notAssigned")}
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          className={cn(
            "h-11 gap-1.5 rounded-xl px-3 font-semibold lg:h-9",
            pickForName && "border-primary text-primary hover:text-primary",
          )}
          aria-label={
            pickForName
              ? t("giveToLabel", { title: plan.title, name: pickForName })
              : t("assignLabel", { title: plan.title })
          }
          onClick={onAssign}
        >
          <CalendarPlus className="size-4" aria-hidden="true" />
          {pickForName ? t("giveTo", { name: pickForName }) : t("assign")}
        </Button>
      </div>
    </li>
  );
}
