import { Children, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { RAIL_WIDTH, SIDEBAR_WIDTH } from "./breakpoints";

const GAP = 14;

/**
 * Cards under each other on a phone, then in columns, as high as their neighbors. A child that
 * should fill its cell has `grow`.
 */
export function Grid({
  tablet = 2,
  desktop = tablet,
  children,
}: {
  tablet?: number;
  desktop?: number;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const columns = width >= SIDEBAR_WIDTH ? desktop : width >= RAIL_WIDTH ? tablet : 1;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -GAP / 2 }}>
      {Children.map(children, (child) =>
        child ? (
          <View style={{ width: `${Math.floor(10_000 / columns) / 100}%`, padding: GAP / 2 }}>
            {child}
          </View>
        ) : null,
      )}
    </View>
  );
}
