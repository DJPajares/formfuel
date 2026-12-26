"use client";

import { type GymRecord, READINESS_SCALE } from "@formfuel/shared";
import { Check, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

export type ReadinessField = "readinessEnergy" | "readinessSoreness";

/** The value of "Somewhere else" among the gyms' ids. */
const ELSEWHERE = "elsewhere";

const SCORE_CLASS =
  "bg-surface-raised h-12 min-w-0 flex-1 rounded-2xl border-transparent text-base tabular-nums lg:h-12 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";
const GYM_CLASS =
  "bg-surface-raised h-12 max-w-full min-w-0 rounded-full border-transparent px-4 text-base md:text-sm lg:h-12 aria-pressed:border-primary aria-pressed:bg-primary/15";

/**
 * The optional questions on the workout overview: where the client trains today and how they feel
 * (PRD §16). Each folds to one line once answered. Neither blocks the start, and neither shows
 * between the sets.
 */
export function BeforeStart({
  gyms,
  gym,
  needsPick,
  missing,
  onGym,
  asksReadiness,
  energy,
  soreness,
  onReadiness,
}: {
  /** The client's gyms; with none there is nothing to ask. */
  gyms: readonly GymRecord[];
  /** The gym picked, or their only one; null when not picked or somewhere else. */
  gym: GymRecord | null;
  needsPick: boolean;
  /** How many of the exercises are known not to be at that gym. */
  missing: number;
  onGym: (gymId: string | null) => void;
  /** False once a set is done: it is about how they feel before training. */
  asksReadiness: boolean;
  energy: number | null;
  soreness: number | null;
  onReadiness: (field: ReadinessField, value: number) => void;
}) {
  const t = useTranslations("Live");
  if (gyms.length === 0 && !asksReadiness) return null;
  return (
    <section
      aria-label={t("beforeStart")}
      className="summary-card flex flex-col gap-3 md:flex-row md:gap-6"
    >
      {gyms.length > 0 && (
        <GymQuestion gyms={gyms} gym={gym} needsPick={needsPick} missing={missing} onPick={onGym} />
      )}
      {gyms.length > 0 && asksReadiness && (
        <div aria-hidden="true" className="bg-border h-px shrink-0 md:h-auto md:w-px" />
      )}
      {asksReadiness && (
        <ReadinessQuestion energy={energy} soreness={soreness} onPick={onReadiness} />
      )}
    </section>
  );
}

/**
 * Folding a question, or opening it again, takes away the button that had the focus: `keepFocus`
 * before the change moves it to the picked option or the Change button that comes in its place.
 */
function useFocusAcross(folded: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const move = useRef(false);
  const was = useRef(folded);
  useEffect(() => {
    if (was.current === folded) return;
    was.current = folded;
    if (!move.current) return;
    move.current = false;
    const target =
      ref.current?.querySelector<HTMLElement>("[aria-pressed=true]") ??
      ref.current?.querySelector<HTMLElement>("button");
    target?.focus({ preventScroll: true });
  }, [folded]);
  return {
    ref,
    keepFocus: () => {
      move.current = true;
    },
  };
}

function GymQuestion({
  gyms,
  gym,
  needsPick,
  missing,
  onPick,
}: {
  gyms: readonly GymRecord[];
  gym: GymRecord | null;
  needsPick: boolean;
  missing: number;
  onPick: (gymId: string | null) => void;
}) {
  const t = useTranslations("AvailableAt");
  const id = useId();
  const [changing, setChanging] = useState(false);
  const open = needsPick || changing;
  const { ref, keepFocus } = useFocusAcross(!open);
  const label = gym?.name ?? t("elsewhere");
  return (
    <div ref={ref} className="flex min-w-0 flex-1 flex-col gap-2.5">
      {open ? (
        <>
          <div className="flex">
            <Question id={id}>{t("whereAsk")}</Question>
          </div>
          <ToggleGroup
            aria-labelledby={id}
            value={needsPick ? [] : [gym?.id ?? ELSEWHERE]}
            onValueChange={([value]) => {
              keepFocus();
              setChanging(false);
              // Nothing: the picked one was tapped again, so it stays.
              if (value) onPick(value === ELSEWHERE ? null : value);
            }}
            className="flex w-full flex-wrap gap-2"
          >
            {[...gyms, { id: ELSEWHERE, name: t("elsewhere") }].map((option) => (
              <ToggleGroupItem
                key={option.id}
                value={option.id}
                variant="outline"
                className={GYM_CLASS}
              >
                <span className="truncate">{option.name}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </>
      ) : (
        <>
          <Answer
            icon={<MapPin className="text-primary size-5 shrink-0" aria-hidden="true" />}
            changeLabel={t("trainingAtLabel", { gym: label })}
            onChange={() => {
              keepFocus();
              setChanging(true);
            }}
          >
            {label}
          </Answer>
        </>
      )}
      {/* Always there, so a screen reader says it when the gym is picked. */}
      <p aria-live="polite" className="text-warning -mt-2 pb-1 pl-7.5 text-sm empty:sr-only">
        {!open && gym && missing > 0 && t("missingHere", { count: missing })}
      </p>
    </div>
  );
}

function ReadinessQuestion({
  energy,
  soreness,
  onPick,
}: {
  energy: number | null;
  soreness: number | null;
  onPick: (field: ReadinessField, value: number) => void;
}) {
  const t = useTranslations("Live");
  const id = useId();
  const [changing, setChanging] = useState(false);
  const answered = energy !== null && soreness !== null;
  const open = !answered || changing;
  const { ref, keepFocus } = useFocusAcross(!open);
  const rows = [
    {
      field: "readinessEnergy",
      label: t("pulseEnergy"),
      hint: t("pulseEnergyHint"),
      value: energy,
    },
    {
      field: "readinessSoreness",
      label: t("pulseSoreness"),
      hint: t("pulseSorenessHint"),
      value: soreness,
    },
  ] as const;
  if (!open) {
    return (
      <div ref={ref} className="flex min-w-0 flex-1 flex-col">
        <Answer
          icon={
            <Check className="text-success size-5 shrink-0" strokeWidth={2.75} aria-hidden="true" />
          }
          changeLabel={t("pulseChange", { energy, soreness })}
          onChange={() => {
            keepFocus();
            setChanging(true);
          }}
        >
          {t("pulseAnswer", { energy, soreness })}
        </Answer>
      </div>
    );
  }
  return (
    <div ref={ref} className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <Question id={`${id}-title`}>{t("pulseTitle")}</Question>
        {changing && (
          <Button
            type="button"
            variant="ghost"
            className="text-primary -mt-3 h-12 shrink-0 px-2 text-base md:text-sm lg:h-12"
            onClick={() => {
              keepFocus();
              setChanging(false);
            }}
          >
            {t("pulseDone")}
          </Button>
        )}
      </div>
      {rows.map((row) => (
        <div key={row.field} className="flex items-center gap-2.5">
          <div className="w-20 shrink-0">
            <p id={`${id}-${row.field}`} className="text-base leading-tight font-medium md:text-sm">
              {row.label}
            </p>
            <p
              id={`${id}-${row.field}-hint`}
              className="text-muted-foreground text-sm leading-tight"
            >
              {row.hint}
            </p>
          </div>
          <ToggleGroup
            aria-labelledby={`${id}-${row.field}`}
            aria-describedby={`${id}-${row.field}-hint`}
            value={row.value === null ? [] : [String(row.value)]}
            onValueChange={(value) => {
              // Tapping the chosen value again keeps it: there is nothing to clear.
              const picked = Number(value[0]);
              if (!picked) return;
              // The second answer folds the question.
              if (!answered && row.value === null) {
                if (energy !== null || soreness !== null) keepFocus();
              }
              onPick(row.field, picked);
            }}
            className="flex min-w-0 flex-1 gap-2"
          >
            {READINESS_SCALE.map((score) => (
              <ToggleGroupItem
                key={score}
                value={String(score)}
                variant="outline"
                aria-label={t("pulseScore", { label: row.label, score })}
                className={cn(SCORE_CLASS, "px-0")}
              >
                {score}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ))}
    </div>
  );
}

function Question({ id, children }: { id: string; children: ReactNode }) {
  const t = useTranslations("Live");
  return (
    <p className="flex min-w-0 grow flex-wrap items-baseline justify-between gap-x-3">
      <span id={id} className="text-base font-semibold">
        {children}
      </span>
      <span className="text-muted-foreground text-sm">{t("optional")}</span>
    </p>
  );
}

/** A question that is answered: one line, with Change. */
function Answer({
  icon,
  changeLabel,
  onChange,
  children,
}: {
  icon: ReactNode;
  /** What the Change button says to a screen reader. */
  changeLabel: string;
  onChange: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("Live");
  return (
    <div className="flex min-h-12 items-center gap-2.5">
      {icon}
      <span className="min-w-0 flex-1 text-base font-semibold break-words">{children}</span>
      <Button
        type="button"
        variant="ghost"
        aria-label={changeLabel}
        className="text-primary h-12 shrink-0 px-2 text-base md:text-sm lg:h-12"
        onClick={onChange}
      >
        {t("change")}
      </Button>
    </div>
  );
}
