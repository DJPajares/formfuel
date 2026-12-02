"use client";

import type { ScheduleMode } from "@formfuel/shared";
import { ArrowLeftRight } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { cn } from "cn";
import { PlanAvatar } from "@/components/plans/plan-avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { FOOD_SHEET_CLASS } from "@/components/food-entry-sheet";
import { ScheduleModePicker } from "@/components/schedule-mode-picker";

export interface AssignCandidate {
  id: string;
  name: string;
  /** The name the monogram is drawn from: the coach's own name rather than "You". */
  avatarName: string;
  isSelf: boolean;
  /** The plan of this coach they train on now, if any. */
  current: { id: string; title: string } | null;
}

/** Picks who trains on a plan (PRD §8): the coach's active clients, and the coach in solo mode. */
export function AssignSheet({
  plan,
  candidates,
  initialPicked,
  onClose,
  onAssign,
}: {
  plan: { id: string; title: string } | null;
  candidates: AssignCandidate[];
  initialPicked: string[];
  onClose: () => void;
  /** Resolves once every assignment is saved or has failed (the caller reports failures). */
  onAssign: (ids: string[], scheduleMode: ScheduleMode) => Promise<void>;
}) {
  return (
    <Sheet open={plan !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        className={cn(FOOD_SHEET_CLASS, "gap-0 rounded-t-3xl p-0 md:rounded-2xl md:pb-0")}
      >
        {plan && (
          // Keyed by plan, so the picks start fresh for each plan.
          <AssignBody
            key={plan.id}
            plan={plan}
            candidates={candidates}
            initialPicked={initialPicked}
            onClose={onClose}
            onAssign={onAssign}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function AssignBody({
  plan,
  candidates,
  initialPicked,
  onClose,
  onAssign,
}: {
  plan: { id: string; title: string };
  candidates: AssignCandidate[];
  initialPicked: string[];
  onClose: () => void;
  onAssign: (ids: string[], scheduleMode: ScheduleMode) => Promise<void>;
}) {
  const t = useTranslations("CoachPlans");
  const format = useFormatter();
  const [picked, setPicked] = useState<string[]>(() =>
    initialPicked.filter((id) => candidates.some((c) => c.id === id && c.current?.id !== plan.id)),
  );
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<ScheduleMode>("rotation");

  const switching = candidates.filter(
    (c) => picked.includes(c.id) && c.current !== null && c.current.id !== plan.id,
  );
  // After a partial failure the ones already assigned show as on this plan: only send the rest.
  const toAssign = picked.filter((id) =>
    candidates.some((c) => c.id === id && c.current?.id !== plan.id),
  );

  function toggle(id: string, checked: boolean) {
    setPicked((prev) => (checked ? [...prev, id] : prev.filter((p) => p !== id)));
  }

  async function submit() {
    setSaving(true);
    await onAssign(toAssign, mode);
    setSaving(false);
  }

  return (
    <>
      <SheetHeader className="gap-1.5 px-5 pt-5 pb-3">
        <p className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
          {t("assignEyebrow")}
        </p>
        <SheetTitle className="text-xl font-extrabold tracking-tight">{plan.title}</SheetTitle>
        <SheetDescription className="text-sm leading-relaxed">{t("assignBody")}</SheetDescription>
      </SheetHeader>

      {/* Only the roster scrolls, so the Assign button stays pinned below it. */}
      <ScrollShadow className="flex min-h-0 flex-col px-3 pb-2">
        {candidates.length === 0 ? (
          <p className="text-muted-foreground px-2 py-6 text-center text-base md:text-sm">
            {t("assignNoClients")}
          </p>
        ) : (
          candidates.map((c) => {
            const onThis = c.current?.id === plan.id;
            const checked = onThis || picked.includes(c.id);
            const sub = c.isSelf
              ? onThis
                ? t("rowOnThis")
                : c.current
                  ? t("rowSelfOn", { title: c.current.title })
                  : t("rowSelf")
              : onThis
                ? t("rowOnThis")
                : c.current
                  ? t("rowOnOther", { title: c.current.title })
                  : t("rowNoPlan");
            const inputId = `assign-${c.id}`;
            return (
              <label
                key={c.id}
                htmlFor={inputId}
                className={cn(
                  "flex min-h-16 items-center gap-3.5 rounded-2xl px-2.5 py-2.5",
                  onThis ? "opacity-75" : "hover:bg-surface-raised/60 cursor-pointer",
                )}
              >
                <PlanAvatar
                  id={c.id}
                  name={c.avatarName}
                  isSelf={c.isSelf}
                  className="size-10 border-0 text-sm"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold">{c.name}</span>
                  <span
                    className={cn(
                      "block truncate text-sm",
                      onThis
                        ? "text-success"
                        : !c.current && !c.isSelf
                          ? "text-warning"
                          : "text-muted-foreground",
                    )}
                  >
                    {sub}
                  </span>
                </span>
                <Checkbox
                  id={inputId}
                  checked={checked}
                  disabled={onThis || saving}
                  onCheckedChange={(next) => toggle(c.id, next)}
                  className="size-6 rounded-lg"
                />
              </label>
            );
          })
        )}
      </ScrollShadow>

      <SheetFooter className="gap-2.5 border-t px-5 pt-4">
        <ScheduleModePicker value={mode} onChange={setMode} disabled={saving} />
        {switching.length > 0 && (
          <p className="bg-surface-raised text-muted-foreground flex gap-2.5 rounded-xl p-3 text-sm leading-relaxed">
            <ArrowLeftRight className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {t("switchNote", {
              names: format.list(
                switching.map((c) => c.name),
                { type: "conjunction" },
              ),
              count: switching.length,
            })}
          </p>
        )}
        <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          <Button
            type="button"
            variant="ghost"
            className="h-12 rounded-xl md:h-10"
            onClick={onClose}
          >
            {t("close")}
          </Button>
          <Button
            type="button"
            className="h-12 rounded-xl px-5 text-base font-semibold md:h-10 md:text-sm"
            focusableWhenDisabled
            disabled={toAssign.length === 0 || saving}
            onClick={() => void submit()}
          >
            {saving
              ? t("assigning")
              : toAssign.length === 0
                ? t("pickWho")
                : t("assignTo", { count: toAssign.length })}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
