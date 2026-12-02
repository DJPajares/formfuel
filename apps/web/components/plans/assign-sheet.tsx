"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { cn } from "cn";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";

export interface AssignCandidate {
  id: string;
  name: string;
  /** The name the monogram is drawn from: the coach's own name rather than "You". */
  avatarName: string;
  isSelf: boolean;
  /** The plan of this coach they train on now, if any. */
  current: { id: string; title: string } | null;
}

/** The calendar a plan is added to (PRD §8.3): opens that client's calendar with the plan picked. */
export const calendarHref = (clientId: string, planId: string) =>
  `/coach/clients/${clientId}/plan?add=${planId}`;

/** Picks whose calendar a plan goes on: the coach's active clients, and the coach in solo mode. */
export function AssignSheet({
  plan,
  candidates,
  onClose,
}: {
  plan: { id: string; title: string } | null;
  candidates: AssignCandidate[];
  onClose: () => void;
}) {
  const t = useTranslations("CoachPlans");
  return (
    <Sheet open={plan !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        className={cn(FOOD_SHEET_CLASS, "gap-0 rounded-t-3xl p-0 md:rounded-2xl md:pb-0")}
      >
        {plan && (
          <>
            <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
              <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                {t("assignEyebrow")}
              </p>
              <SheetTitle className="text-xl font-extrabold tracking-tight">
                {plan.title}
              </SheetTitle>
              <SheetDescription className="text-sm leading-relaxed">
                {t("assignBody")}
              </SheetDescription>
            </SheetHeader>
            <ScrollShadow className="flex min-h-0 flex-col px-3 pb-2">
              {candidates.length === 0 ? (
                <p className="text-muted-foreground px-2 py-6 text-center text-base md:text-sm">
                  {t("assignNoClients")}
                </p>
              ) : (
                candidates.map((c) => (
                  <Link
                    key={c.id}
                    href={calendarHref(c.id, plan.id)}
                    className="hover:bg-surface-raised/60 focus-visible:ring-ring flex min-h-16 items-center gap-3.5 rounded-2xl px-2.5 py-2.5 outline-none focus-visible:ring-3"
                  >
                    <PlanAvatar
                      id={c.id}
                      name={c.avatarName}
                      isSelf={c.isSelf}
                      className="size-10 border-0 text-sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-semibold">{c.name}</span>
                      <span className="text-muted-foreground block truncate text-sm">
                        {c.isSelf ? t("rowSelfCalendar") : t("rowCalendar")}
                      </span>
                    </span>
                    <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
                  </Link>
                ))
              )}
            </ScrollShadow>
            <SheetFooter className="border-t px-5 pt-4">
              <Button
                type="button"
                variant="ghost"
                className="h-12 rounded-xl md:h-10"
                onClick={onClose}
              >
                {t("close")}
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
