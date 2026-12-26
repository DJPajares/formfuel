import { useId } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useColors } from "./colors";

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
