import { useState } from "react";
import { Animated, Pressable, type PressableProps } from "react-native";
import { useReducedMotion } from "../lib/use-reduced-motion";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A `Pressable` that gives a little under the finger. */
export function Press({ onPressIn, onPressOut, ...props }: Omit<PressableProps, "style" | "ref">) {
  const still = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  return (
    <AnimatedPressable
      {...props}
      style={{ transform: [{ scale }] }}
      onPressIn={(event) => {
        if (!still) {
          Animated.timing(scale, { toValue: 0.97, duration: 90, useNativeDriver: true }).start();
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        Animated.spring(scale, {
          toValue: 1,
          speed: 40,
          bounciness: 8,
          useNativeDriver: true,
        }).start();
        onPressOut?.(event);
      }}
    />
  );
}
