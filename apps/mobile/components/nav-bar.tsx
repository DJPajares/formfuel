import { NAV_BAR, NAV_NOTCH } from "@formfuel/shared";
import type { LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Animated, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { useColors } from "./colors";
import { Press } from "./press";
import { Text } from "./text";

type NavTab = { key: string; label: string; icon: LucideIcon; onPress: () => void };

/**
 * The phone's bottom bar, as on the web: a floating bar with a notch, and a circle in it that
 * slides to the current tab. The page itself changes at once; only the bar moves, off the
 * JavaScript thread, so it stays smooth while that page renders.
 */
export function NavBar({
  tabs,
  current,
  coach,
}: {
  tabs: NavTab[];
  /** -1 on a page that belongs to no tab. */
  current: number;
  coach: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: screen } = useWindowDimensions();
  const left = Math.max(NAV_BAR.gap, insets.left);
  const right = Math.max(NAV_BAR.gap, insets.right);
  const width = Math.min(NAV_BAR.maxWidth, screen - left - right);
  const step = (width - 2 * NAV_BAR.padding) / tabs.length;

  const none = current < 0;
  // With no current tab it closes, and opens again, where it was.
  const [index, setIndex] = useState(Math.max(0, current));
  if (!none && current !== index) setIndex(current);
  const at = useSpring(index);
  const shown = useSpring(none ? 0 : 1);
  const hop = useHop(index);

  /** The middle of the current tab, from the bar's left edge. */
  const middle = at.interpolate({
    inputRange: [0, 1],
    outputRange: [NAV_BAR.padding + step / 2, NAV_BAR.padding + step * 1.5],
  });
  const notch = (path: string, fill: string, inset: number) => (
    <View
      style={{
        position: "absolute",
        top: inset,
        right: inset,
        bottom: inset,
        left: inset,
        borderRadius: NAV_BAR.radius - inset,
        overflow: "hidden",
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          left: -NAV_NOTCH.width / 2 - inset,
          width: NAV_NOTCH.width,
          height: NAV_NOTCH.height,
          transform: [
            { translateX: middle },
            {
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [-NAV_NOTCH.away, 0],
                extrapolate: "clamp",
              }),
            },
          ],
        }}
      >
        <Svg width={NAV_NOTCH.width} height={NAV_NOTCH.height} viewBox={NAV_NOTCH.viewBox}>
          <Path d={path} fill={fill} />
        </Svg>
      </Animated.View>
    </View>
  );

  return (
    <View
      className="items-center bg-background"
      style={{
        paddingLeft: left,
        paddingRight: right,
        // Just over the home indicator, but clear of Android's row of three buttons.
        paddingBottom:
          insets.bottom > 40
            ? insets.bottom + NAV_BAR.gap
            : Math.max(NAV_BAR.gap, insets.bottom - 8),
      }}
    >
      <View accessibilityRole="tablist" style={{ width, height: NAV_BAR.height }}>
        <View
          pointerEvents="none"
          accessible={false}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        >
          <View
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              borderRadius: NAV_BAR.radius,
              boxShadow: "0 8px 24px -6px rgba(0, 0, 0, 0.28)",
            }}
          />
          {notch(NAV_NOTCH.outline, colors.border, 0)}
          {notch(NAV_NOTCH.surface, colors.surface, 1)}
        </View>
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            zIndex: 1,
            top: -NAV_BAR.rise,
            left: -NAV_BAR.circle / 2,
            width: NAV_BAR.circle,
            height: NAV_BAR.circle,
            borderRadius: NAV_BAR.circle / 2,
            backgroundColor: colors[coach ? "coach" : "primary"],
            transform: [
              { translateX: middle },
              { translateY: hop.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 8, 0] }) },
              {
                scale: Animated.multiply(
                  shown,
                  hop.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0.8, 1] }),
                ),
              },
            ],
          }}
        />
        {tabs.map((tab, i) => (
          <View
            key={tab.key}
            style={{
              position: "absolute",
              // The current tab's icon is on the circle; the others pass under it.
              zIndex: i === current ? 2 : 0,
              left: NAV_BAR.padding + i * step,
              width: step,
            }}
          >
            <Item tab={tab} on={i === current} coach={coach} />
          </View>
        ))}
      </View>
    </View>
  );
}

function Item({ tab, on, coach }: { tab: NavTab; on: boolean; coach: boolean }) {
  const colors = useColors();
  const up = useSpring(on ? 1 : 0);
  const Icon = tab.icon;
  return (
    <Press
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: on }}
      onPress={tab.onPress}
      // The circle stands out above the bar, and is part of the tab there too.
      hitSlop={on ? { top: NAV_BAR.rise } : undefined}
      className="h-16 items-center justify-center gap-1 rounded-lg active:opacity-80"
    >
      <Animated.View
        style={{
          transform: [
            {
              translateY: up.interpolate({
                // Sets off a little later, when the circle is about to be under it.
                inputRange: [0, 0.3, 1],
                outputRange: [0, 0, -NAV_BAR.lift],
              }),
            },
          ],
        }}
      >
        <Icon
          size={24}
          color={
            colors[!on ? "muted-foreground" : coach ? "coach-foreground" : "primary-foreground"]
          }
        />
      </Animated.View>
      <Text
        numberOfLines={1}
        // The bar has a fixed height, and four labels have to fit beside each other.
        maxFontSizeMultiplier={1.15}
        style={{ marginHorizontal: -6 }}
        className={`text-sm ${on ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}
      >
        {tab.label}
      </Text>
    </Press>
  );
}

/** Follows `to` with a small bounce, or at once with reduced motion. */
function useSpring(to: number): Animated.Value {
  const still = useReducedMotion();
  const [value] = useState(() => new Animated.Value(to));
  useEffect(() => {
    if (still) return value.setValue(to);
    const move = Animated.spring(value, {
      toValue: to,
      speed: 18,
      bounciness: 5,
      useNativeDriver: true,
    });
    move.start();
    return () => move.stop();
  }, [still, value, to]);
  return value;
}

/**
 * Runs from 0 to 1 each time `index` changes: the circle ducks into the bar and pops up again. One
 * animation, not a sequence, whose second step would wait for the JavaScript thread.
 */
function useHop(index: number): Animated.Value {
  const still = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  const last = useRef(index);
  useEffect(() => {
    if (last.current === index) return;
    last.current = index;
    if (still) return value.setValue(0);
    value.setValue(0);
    const move = Animated.timing(value, { toValue: 1, duration: 350, useNativeDriver: true });
    move.start();
    return () => move.stop();
  }, [index, still, value]);
  return value;
}
