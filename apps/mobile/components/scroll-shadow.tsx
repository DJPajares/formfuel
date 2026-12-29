import { type ReactNode, useLayoutEffect, useState } from "react";
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { type Color, useColors } from "./colors";

export type ScrollShadowOrientation = "vertical" | "horizontal";

/** 1 px of slack absorbs sub-pixel rounding at either end (matching web ScrollShadow). */
const SLACK = 1;
const FADE_MS = 150;

/** Pure edge visibility rule: fade an edge only while more content sits beyond it. */
export function scrollEdges(offset: number, viewport: number, content: number) {
  if (viewport <= 0) return { start: false, end: false };
  const max = Math.max(0, content - viewport);
  if (max <= SLACK) return { start: false, end: false };
  const clamped = Math.max(0, Math.min(offset, max));
  return {
    start: clamped > SLACK,
    end: max - clamped > SLACK,
  };
}

type ScrollCallbacks = {
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
  onContentSizeChange?: (width: number, height: number) => void;
};

function createScrollShadow(orientation: ScrollShadowOrientation) {
  const horizontal = orientation === "horizontal";
  const start = new Animated.Value(0);
  const end = new Animated.Value(0);
  let offset = 0;
  let viewport = 0;
  let content = 0;
  let shownStart = false;
  let shownEnd = false;
  let still = true;

  function animate(value: Animated.Value, show: boolean) {
    const toValue = show ? 1 : 0;
    if (still) {
      value.setValue(toValue);
      return;
    }
    Animated.timing(value, {
      toValue,
      duration: FADE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }

  function update() {
    const next = scrollEdges(offset, viewport, content);
    if (next.start !== shownStart) {
      shownStart = next.start;
      animate(start, shownStart);
    }
    if (next.end !== shownEnd) {
      shownEnd = next.end;
      animate(end, shownEnd);
    }
  }

  function clampOffset() {
    if (viewport <= 0) return;
    offset = Math.max(0, Math.min(offset, Math.max(0, content - viewport)));
  }

  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset = horizontal ? nativeEvent.contentOffset.x : nativeEvent.contentOffset.y;
    viewport = horizontal
      ? nativeEvent.layoutMeasurement.width
      : nativeEvent.layoutMeasurement.height;
    content = horizontal ? nativeEvent.contentSize.width : nativeEvent.contentSize.height;
    update();
  };

  const onLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    viewport = horizontal ? nativeEvent.layout.width : nativeEvent.layout.height;
    clampOffset();
    update();
  };

  const onContentSizeChange = (width: number, height: number) => {
    content = horizontal ? width : height;
    clampOffset();
    update();
  };

  const scrollProps = {
    scrollEventThrottle: 16,
    onScroll,
    onLayout,
    onContentSizeChange,
  };

  /** Combines scroll-shadow tracking with any existing ScrollView/FlatList handlers. */
  function merge(...others: (ScrollCallbacks | null | undefined)[]) {
    return {
      scrollEventThrottle: 16,
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        onScroll(event);
        for (const other of others) other?.onScroll?.(event);
      },
      onLayout: (event: LayoutChangeEvent) => {
        onLayout(event);
        for (const other of others) other?.onLayout?.(event);
      },
      onContentSizeChange: (width: number, height: number) => {
        onContentSizeChange(width, height);
        for (const other of others) other?.onContentSizeChange?.(width, height);
      },
    };
  }

  return {
    start,
    end,
    scrollProps,
    merge,
    /** Call when a keyed ScrollView/FlatList remounts at offset 0 without firing onScroll. */
    reset: () => {
      offset = 0;
      update();
    },
    setStill: (next: boolean) => {
      still = next;
    },
  };
}

export type ScrollShadowState = ReturnType<typeof createScrollShadow>;

/**
 * Tracks a ScrollView or FlatList without React re-renders during scroll, driving native-driver
 * edge fade opacities for `<ScrollShadow>`.
 */
export function useScrollShadow(
  orientation: ScrollShadowOrientation = "vertical",
): ScrollShadowState {
  const still = useReducedMotion();
  const [shadow] = useState(() => createScrollShadow(orientation));
  useLayoutEffect(() => {
    shadow.setStill(still);
  }, [shadow, still]);
  return shadow;
}

/**
 * Wraps a ScrollView or FlatList and fades whichever edge still has more content to scroll to
 * (the native counterpart to web's ScrollShadow and PageScrollShadow).
 */
export function ScrollShadow({
  shadow,
  orientation = "vertical",
  size = orientation === "horizontal" ? 24 : 40,
  color = "background",
  className = "",
  style,
  children,
}: {
  shadow: ScrollShadowState;
  orientation?: ScrollShadowOrientation;
  /** Fade length in pixels. Defaults to 40 vertically and 24 horizontally. */
  size?: number;
  /** Surface color token the edges fade into. */
  color?: Color;
  className?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const colors = useColors();
  const fill = colors[color];
  const horizontal = orientation === "horizontal";

  const startBox: ViewStyle = horizontal
    ? { position: "absolute", top: 0, bottom: 0, left: 0, width: size }
    : { position: "absolute", top: 0, left: 0, right: 0, height: size };
  const endBox: ViewStyle = horizontal
    ? { position: "absolute", top: 0, bottom: 0, right: 0, width: size }
    : { position: "absolute", bottom: 0, left: 0, right: 0, height: size };

  return (
    <View className={className} style={style}>
      {children}
      <Animated.View
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[startBox, { opacity: shadow.start }]}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient
              id="fade"
              x1="0%"
              y1="0%"
              x2={horizontal ? "100%" : "0%"}
              y2={horizontal ? "0%" : "100%"}
            >
              <Stop offset="0%" stopColor={fill} stopOpacity={1} />
              <Stop offset="100%" stopColor={fill} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[endBox, { opacity: shadow.end }]}
      >
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient
              id="fade"
              x1={horizontal ? "100%" : "0%"}
              y1={horizontal ? "0%" : "100%"}
              x2="0%"
              y2="0%"
            >
              <Stop offset="0%" stopColor={fill} stopOpacity={1} />
              <Stop offset="100%" stopColor={fill} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#fade)" />
        </Svg>
      </Animated.View>
    </View>
  );
}
