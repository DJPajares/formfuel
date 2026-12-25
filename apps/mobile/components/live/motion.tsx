import { type ReactNode, useEffect, useState } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "../../lib/use-reduced-motion";

/** Breathes behind a running rest: slowly in and out, or not there with reduced motion. */
export function Pulse({
  scale,
  opacity,
  style,
}: {
  /** From rest to the fullest, and back. */
  scale: [number, number];
  opacity: [number, number];
  style?: StyleProp<ViewStyle>;
}) {
  const still = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const half = { duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: true };
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, { ...half, toValue: 1 }),
        Animated.timing(value, { ...half, toValue: 0 }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, value]);
  if (still) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
        style,
        {
          opacity: value.interpolate({ inputRange: [0, 1], outputRange: opacity }),
          transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: scale }) }],
        },
      ]}
    />
  );
}

/** Springs in once. Give it a `key` that changes, such as the second, to do it again. */
export function PopIn({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) value.setValue(1);
    else Animated.spring(value, { toValue: 1, speed: 20, useNativeDriver: true }).start();
  }, [still, value]);
  return (
    <Animated.View
      style={{
        opacity: value,
        transform: [{ scale: value.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
