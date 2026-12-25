import { type ReactNode, useId, useState } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { type Color, useColors } from "./colors";

export type Tone = "steady" | "celebrate" | "care";

/** Two soft lights over the card: one at the top right, one at the bottom left, as on the web. */
const LIGHTS: Record<Tone, [Color, number][]> = {
  steady: [
    ["primary", 0.14],
    ["coach", 0.09],
  ],
  celebrate: [
    ["primary", 0.16],
    ["success", 0.11],
  ],
  care: [
    ["warning", 0.15],
    ["primary", 0.1],
  ],
};
const PLACES = [
  { x: 0.85, y: 0.15, reach: 0.55 },
  { x: 0.14, y: 0.89, reach: 0.5 },
];

/** The card a page leads with. */
export function Hero({
  tone = "steady",
  marked = false,
  className = "",
  children,
}: {
  tone?: Tone;
  /** Outlined, for a workout in progress. */
  marked?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <View
      className={`overflow-hidden rounded-2xl border bg-card p-5 ${
        marked ? "border-primary/40" : "border-border"
      } ${className}`}
    >
      <Glow
        lights={LIGHTS[tone].map(([color, opacity], i) => ({ ...PLACES[i]!, color, opacity }))}
      />
      {children}
    </View>
  );
}

/** One light behind a person's avatar. */
export function ProfileGlow() {
  return <Glow lights={[{ x: 1, y: 0, reach: 0.4, color: "primary", opacity: 0.2 }]} />;
}

/** The brand's color from the top, fading out downwards. */
export function TopFade({ opacity, className }: { opacity: number; className: string }) {
  const colors = useColors();
  const id = useId();
  return (
    <View accessible={false} pointerEvents="none" className={className}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={colors.primary} stopOpacity={opacity} />
            <Stop offset={1} stopColor={colors.primary} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

function Glow({
  lights,
}: {
  lights: { x: number; y: number; reach: number; color: Color; opacity: number }[];
}) {
  const colors = useColors();
  const id = useId();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  return (
    <View
      accessible={false}
      pointerEvents="none"
      className="absolute inset-0"
      onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
    >
      {width > 0 && (
        <Svg width={width} height={height}>
          <Defs>
            {lights.map(({ x, y, reach, color, opacity }, i) => (
              <RadialGradient
                key={i}
                id={`${id}${i}`}
                gradientUnits="userSpaceOnUse"
                cx={x * width}
                cy={y * height}
                // Measured to the farthest corner, as in CSS.
                r={reach * Math.hypot(Math.max(x, 1 - x) * width, Math.max(y, 1 - y) * height)}
              >
                <Stop offset={0} stopColor={colors[color]} stopOpacity={opacity} />
                <Stop offset={1} stopColor={colors[color]} stopOpacity={0} />
              </RadialGradient>
            ))}
          </Defs>
          {lights.map(({ color }, i) => (
            <Rect key={color} width={width} height={height} fill={`url(#${id}${i})`} />
          ))}
        </Svg>
      )}
    </View>
  );
}
