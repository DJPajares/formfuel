import type { ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { useColors } from "../colors";

/** A timer's ring, emptying clockwise from the top as `share` goes from 1 to 0. */
export function Ring({
  share,
  size,
  children,
}: {
  share: number;
  size: number;
  children: ReactNode;
}) {
  const colors = useColors();
  const length = 2 * Math.PI * 20;
  const ring = { cx: 24, cy: 24, r: 20, fill: "none", strokeWidth: 4 };
  return (
    <View style={{ width: size, height: size }} className="items-center justify-center">
      <View className="absolute inset-0">
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Circle {...ring} stroke={colors["surface-raised"]} />
          {share > 0 && (
            <Circle
              {...ring}
              stroke={colors["energy-ink"]}
              strokeLinecap="round"
              strokeDasharray={length}
              strokeDashoffset={length * (1 + Math.min(1, share))}
              transform="rotate(-90 24 24)"
            />
          )}
        </Svg>
      </View>
      {children}
    </View>
  );
}
