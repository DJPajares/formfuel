import type { ClientProgress } from "../lib/progress";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useFormatter } from "use-intl";
import { useColors } from "./colors";
import { Fill, useCount } from "./motion";
import { Text } from "./text";

// The pieces of a summary card, as on the web (docs/brand/README.md, "Summary cards"): a title, a
// ring, bars, weekly columns and a trend line. The numbers beside them carry the meaning.

export type Tone = "primary" | "success" | "warning" | "danger" | "pr";

const FILL: Record<Tone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  pr: "bg-pr",
};

/** A filled card, never outlined, so a page reads as a few calm blocks. */
export const SUMMARY_CARD = "rounded-4xl bg-card p-[18px]";

const tabular = { fontVariant: ["tabular-nums" as const] };
const share = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/** A card's title, with a short note at the end and a chevron when the card opens a page. */
export function CardHeading({
  title,
  note,
  opens = false,
}: {
  title: string;
  note?: string | null;
  opens?: boolean;
}) {
  const colors = useColors();
  return (
    <View className={`flex-row items-center justify-between ${note ? "gap-3" : "gap-1"}`}>
      <Text
        accessibilityRole="header"
        className="shrink text-lg font-semibold tracking-tight text-card-foreground"
      >
        {title}
      </Text>
      {(note || opens) && (
        <View className="shrink flex-row items-center gap-1.5">
          {note && (
            <Text numberOfLines={1} className="shrink text-sm text-muted-foreground">
              {note}
            </Text>
          )}
          {opens && (
            <ChevronRight size={18} color={colors["muted-foreground"]} style={{ flexShrink: 0 }} />
          )}
        </View>
      )}
    </View>
  );
}

/** The width of the line and the size of the number, by how large the ring is and what it holds. */
const ringLook = (size: number, label: string) =>
  size >= 160
    ? { stroke: 18, text: "text-6xl leading-[60px] tracking-tighter" }
    : size >= 104
      ? { stroke: 12, text: "text-3xl leading-9 tracking-tight" }
      : size >= 80
        ? {
            stroke: 10,
            text: `${label.length > 5 ? "text-base" : label.length > 3 ? "text-xl" : "text-2xl"} leading-7 tracking-tight`,
          }
        : { stroke: 6, text: size >= 56 ? "text-base" : "text-sm" };

/** A progress ring that fills when it appears, unless it is `still`: one of many. */
export function Ring({
  value,
  label,
  under,
  size = 112,
  tone = "primary",
  still = false,
}: {
  /** The share done, 0 to 1. */
  value: number;
  /** Inside it: a number. */
  label: string;
  /** What the number counts. */
  under?: string;
  size?: number;
  tone?: Tone;
  still?: boolean;
}) {
  const done = share(value);
  const shown = useCount(done, still ? done : 0);
  const colors = useColors();
  const { stroke, text } = ringLook(size, label);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const ring = { cx: size / 2, cy: size / 2, r: radius, fill: "none", strokeWidth: stroke };
  return (
    <View className="shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <View className="absolute inset-0">
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle {...ring} stroke={colors["surface-raised"]} />
          {done > 0 && (
            <Circle
              {...ring}
              stroke={colors[tone]}
              strokeLinecap="round"
              strokeDasharray={length}
              strokeDashoffset={length * (1 - shown)}
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          )}
        </Svg>
      </View>
      {/* It has to stay inside the ring, however large the phone's text is. */}
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.2}
        style={[tabular, { maxWidth: size - stroke * 2 - 8 }]}
        className={`font-bold text-card-foreground ${text}`}
      >
        {label}
      </Text>
      {under && (
        <Text
          maxFontSizeMultiplier={1.2}
          className={`${size >= 160 ? "text-base" : "text-sm"} text-muted-foreground`}
        >
          {under}
        </Text>
      )}
    </View>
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
    <View accessible className="gap-1.5">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text className="text-sm font-medium text-card-foreground">{label}</Text>
        <Text style={tabular} className="text-sm text-muted-foreground">
          {note}
        </Text>
      </View>
      <View className="h-2 overflow-hidden rounded-full bg-surface-raised">
        <Fill share={share(value)} className={FILL[tone]} />
      </View>
    </View>
  );
}

const COLUMNS = 84;
/** Over each column, for its number. */
const COUNT = 22;

/**
 * Workouts per week as columns, oldest first: full color and a check where the target was met,
 * softer where it wasn't. Only a picture: say the counts on what holds it.
 */
export function WeekColumns({
  weeks,
  tight = false,
  height = COLUMNS,
}: {
  weeks: readonly Pick<
    ClientProgress["weeks"][number],
    "weekStart" | "completed" | "target" | "met"
  >[];
  /** In a card half as wide. */
  tight?: boolean;
  height?: number;
}) {
  const format = useFormatter();
  const colors = useColors();
  const top = Math.max(1, ...weeks.map((week) => Math.max(week.completed, week.target ?? 0)));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`flex-row items-end ${tight ? "gap-1" : "gap-1.5"}`}
      style={{ height }}
    >
      {weeks.map(({ weekStart, completed, target, met }) => (
        <View key={weekStart} className="flex-1 items-center">
          {completed > 0 && (
            <Text
              maxFontSizeMultiplier={1.1}
              style={tabular}
              className="text-sm text-muted-foreground"
            >
              {format.number(completed)}
            </Text>
          )}
          <View
            className={`w-full items-center overflow-hidden rounded-md ${
              completed === 0 ? "bg-surface-raised" : met ? "bg-primary" : "bg-primary/50"
            }`}
            style={{ height: Math.max(6, (height - COUNT) * (completed / top)) }}
          >
            {met && target !== null && completed > 0 && (
              <View className="mt-1">
                <Check size={12} strokeWidth={3} color={colors["primary-foreground"]} />
              </View>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

const PAD = 4;

/** How a lift moved over its last workouts, as wide as its box. Needs two values. */
export function TrendLine({
  values,
  tone = "pr",
  height = 56,
}: {
  values: readonly number[];
  tone?: Tone;
  height?: number;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const span = Math.max(...values) - low;
  const step = (width - PAD * 2) / (values.length - 1);
  const line = values
    .map((value, i) => {
      const y =
        span === 0 ? height / 2 : height - PAD - ((value - low) / span) * (height - PAD * 2);
      return `${(PAD + i * step).toFixed(1)} ${y.toFixed(1)}`;
    })
    .join("L");
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          <Path
            d={`M${line}L${width - PAD} ${height}L${PAD} ${height}Z`}
            fill={colors[tone]}
            opacity={0.14}
          />
          <Path
            d={`M${line}`}
            fill="none"
            stroke={colors[tone]}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      )}
    </View>
  );
}
