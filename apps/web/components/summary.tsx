"use client";

import { Check, ChevronRight } from "lucide-react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useFormatter } from "next-intl";
import type { ReactNode } from "react";
import { SPRING_RING } from "@/lib/motion";
import { cn } from "@/lib/utils";

// The pieces of a summary card (docs/brand/README.md, "Summary cards"): a title, a ring, bars, weekly
// columns and a trend line. All decorative: the numbers beside them carry the meaning.

export type Tone = "primary" | "success" | "warning" | "danger" | "pr";

const STROKE: Record<Tone, string> = {
  primary: "stroke-primary",
  success: "stroke-success",
  warning: "stroke-warning",
  danger: "stroke-danger",
  pr: "stroke-pr",
};
const FILL: Record<Tone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  pr: "bg-pr",
};

const share = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/** A card's title, with a short note at the end and a chevron when the card opens a page. */
export function CardHeading({
  id,
  title,
  note,
  opens = false,
}: {
  id?: string;
  title: string;
  note?: ReactNode;
  opens?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-semibold tracking-tight">
        {title}
      </h2>
      {(note || opens) && (
        <span className="text-muted-foreground inline-flex min-w-0 items-center gap-1.5 text-sm">
          <span className="truncate">{note}</span>
          {opens && <ChevronRight className="size-4.5 shrink-0" aria-hidden="true" />}
        </span>
      )}
    </div>
  );
}

/** A progress ring with its number inside. `value` is the share done, 0 to 1. */
export function Ring({
  value,
  size = 112,
  stroke = 12,
  tone = "primary",
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const done = share(value);
  const circle = { cx: size / 2, cy: size / 2, r: radius, fill: "none", strokeWidth: stroke };
  return (
    <div
      className="relative grid shrink-0 place-items-center text-center leading-tight tabular-nums"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 size-full -rotate-90"
        aria-hidden="true"
      >
        <circle {...circle} className="stroke-surface-raised" />
        {/* A round cap would still draw a dot at nothing done. */}
        {done > 0 && (
          <m.circle
            {...circle}
            className={STROKE[tone]}
            strokeLinecap="round"
            strokeDasharray={length}
            initial={reducedMotion !== false ? false : { strokeDashoffset: length }}
            animate={{ strokeDashoffset: length * (1 - done) }}
            transition={reducedMotion !== false ? { duration: 0 } : SPRING_RING}
          />
        )}
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

/**
 * Dual concentric progress ring for Form + Fuel (PRD §12.4): the larger outer ring tracks Fuel
 * (the 70–80% driver) and the inner ring tracks Form (today's workout or rest-day recovery).
 */
export function TwinRing({
  fuelValue,
  formValue,
  size = 136,
  outerStroke = 10,
  innerStroke = 7,
  fuelTone = "success",
  formTone = "primary",
  children,
}: {
  fuelValue: number;
  formValue: number;
  size?: number;
  outerStroke?: number;
  innerStroke?: number;
  fuelTone?: Tone;
  formTone?: Tone;
  children: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const outerRadius = (size - outerStroke) / 2;
  const innerRadius = outerRadius - outerStroke / 2 - innerStroke / 2 - 3;
  const outerLength = 2 * Math.PI * outerRadius;
  const innerLength = 2 * Math.PI * innerRadius;
  const fuelDone = share(fuelValue);
  const formDone = share(formValue);
  const outerCircle = {
    cx: size / 2,
    cy: size / 2,
    r: outerRadius,
    fill: "none",
    strokeWidth: outerStroke,
  };
  const innerCircle = {
    cx: size / 2,
    cy: size / 2,
    r: innerRadius,
    fill: "none",
    strokeWidth: innerStroke,
  };
  return (
    <div
      className="relative grid shrink-0 place-items-center text-center leading-tight tabular-nums"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="absolute inset-0 size-full -rotate-90"
        aria-hidden="true"
      >
        <circle {...outerCircle} className="stroke-surface-raised" />
        {fuelDone > 0 && (
          <m.circle
            {...outerCircle}
            className={STROKE[fuelTone]}
            strokeLinecap="round"
            strokeDasharray={outerLength}
            initial={reducedMotion !== false ? false : { strokeDashoffset: outerLength }}
            animate={{ strokeDashoffset: outerLength * (1 - fuelDone) }}
            transition={reducedMotion !== false ? { duration: 0 } : SPRING_RING}
          />
        )}
        <circle {...innerCircle} className="stroke-surface-raised" />
        {formDone > 0 && (
          <m.circle
            {...innerCircle}
            className={STROKE[formTone]}
            strokeLinecap="round"
            strokeDasharray={innerLength}
            initial={reducedMotion !== false ? false : { strokeDashoffset: innerLength }}
            animate={{ strokeDashoffset: innerLength * (1 - formDone) }}
            transition={reducedMotion !== false ? { duration: 0 } : SPRING_RING}
          />
        )}
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

/** The usual inside of a ring: a big number over what it counts. */
export function RingNumber({ value, label }: { value: string; label?: string }) {
  return (
    <>
      <span className="block text-3xl leading-none font-bold tracking-tight">{value}</span>
      {label && <span className="text-muted-foreground mt-0.5 block text-sm">{label}</span>}
    </>
  );
}

/** A labelled progress bar. `value` is the share done, 0 to 1. */
export function MeterBar({
  label,
  note,
  value,
  tone = "primary",
}: {
  label: string;
  note: string;
  value: number;
  tone?: Tone;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm tabular-nums">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground shrink-0">{note}</span>
      </div>
      <div className="bg-surface-raised h-2 overflow-hidden rounded-full" aria-hidden="true">
        <div
          className={cn("h-full rounded-full transition-[width] duration-200", FILL[tone])}
          style={{ width: `${share(value) * 100}%` }}
        />
      </div>
    </div>
  );
}

export interface WeekColumn {
  weekStart: string;
  completed: number;
  target: number | null;
  met: boolean;
}

/**
 * Workouts per week as columns, oldest first: full color and a check where the target was met, softer
 * where it wasn't. The count sits over each column.
 */
export function WeekColumns({
  weeks,
  label,
  className,
}: {
  weeks: readonly WeekColumn[];
  /** The whole chart in words, for screen readers. */
  label: string;
  /** Sets the height. */
  className?: string;
}) {
  const format = useFormatter();
  const top = Math.max(1, ...weeks.map((week) => Math.max(week.completed, week.target ?? 0)));
  return (
    <>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className={cn("flex items-stretch gap-1.5", className)}>
        {weeks.map((week) => (
          <span
            key={week.weekStart}
            className="text-muted-foreground flex min-w-0 flex-1 flex-col items-center text-sm leading-none tabular-nums"
          >
            <span className="flex min-h-0 w-full flex-1 flex-col items-center justify-end gap-1.5">
              {week.completed > 0 && <span>{format.number(week.completed)}</span>}
              {/* 1.25rem of the height is the number's. */}
              <span
                className={cn(
                  "text-primary-foreground flex min-h-1.5 w-full items-start justify-center overflow-hidden rounded-md",
                  week.completed === 0
                    ? "bg-surface-raised"
                    : week.met
                      ? "bg-primary"
                      : "bg-primary/50",
                )}
                style={{ height: `calc((100% - 1.25rem) * ${week.completed / top})` }}
              >
                {week.met && week.target !== null && week.completed > 0 && (
                  <Check className="mt-1 size-3 shrink-0" strokeWidth={3} />
                )}
              </span>
            </span>
          </span>
        ))}
      </span>
    </>
  );
}

const TREND = { width: 120, height: 48, pad: 4 };

/** How a lift moved over its last workouts. Needs two values; stretches to its box. */
export function TrendLine({
  values,
  tone = "pr",
  className,
}: {
  values: readonly number[];
  tone?: Tone;
  className?: string;
}) {
  if (values.length < 2) return null;
  const { width, height, pad } = TREND;
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const step = (width - pad * 2) / (values.length - 1);
  const line = values
    .map((value, i) => {
      const y =
        span === 0 ? height / 2 : height - pad - ((value - low) / span) * (height - pad * 2);
      return `${(pad + i * step).toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("L");
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn("h-14 w-full overflow-visible", className)}
    >
      <path
        d={`M${line}L${width - pad} ${height}L${pad} ${height}Z`}
        fill={`var(--${tone})`}
        opacity={0.14}
      />
      <path
        d={`M${line}`}
        className={cn("fill-none", STROKE[tone])}
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
