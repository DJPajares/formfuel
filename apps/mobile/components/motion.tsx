import { type ReactNode, useEffect, useRef, useState } from "react";
import { Animated, Easing, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./text";
import { useResolveClassNames } from "uniwind";
import { useReducedMotion } from "../lib/use-reduced-motion";

// Everything that moves by itself. It is short, never in the way of a tap, and with reduced motion
// it is simply there.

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

/** Comes into its place once, when it appears: from a little below, or from a side. */
export function Enter({
  x = 0,
  y = 8,
  delay = 0,
  className = "",
  children,
}: {
  x?: number;
  y?: number;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  const still = useReducedMotion();
  const box = useResolveClassNames(className);
  const [value] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) return value.setValue(1);
    const move = Animated.timing(value, {
      toValue: 1,
      duration: 220,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    move.start();
    return () => move.stop();
  }, [still, value, delay]);
  const from = (start: number) =>
    value.interpolate({ inputRange: [0, 1], outputRange: [start, 0] });
  return (
    <Animated.View
      style={[
        box,
        { opacity: value, transform: [{ translateX: from(x) }, { translateY: from(y) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * The filled part of a bar: from nothing at first, and then with each change. The track around it
 * gives the height and the round ends.
 */
export function Fill({ share, className }: { share: number; className: string }) {
  const to = Math.max(0, Math.min(1, share));
  const still = useReducedMotion();
  const [value] = useState(() => new Animated.Value(still ? to : 0));
  useEffect(() => {
    if (still) return value.setValue(to);
    const move = Animated.timing(value, {
      toValue: to,
      duration: 500,
      easing: Easing.out(Easing.cubic),
      // A width can't move without layout.
      useNativeDriver: false,
    });
    move.start();
    return () => move.stop();
  }, [still, value, to]);
  const color = useResolveClassNames(className);
  return (
    <Animated.View
      style={[
        color,
        {
          height: "100%",
          borderRadius: 999,
          width: value.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
        },
      ]}
    />
  );
}

const COUNT_MS = 600;

/** A number on its way to `value`, from the one before, or from `start` when it appears. */
export function useCount(value: number, start: number): number {
  const still = useReducedMotion();
  const [shown, setShown] = useState(start);
  const last = useRef(start);
  useEffect(() => {
    if (still) {
      last.current = value;
      return;
    }
    const from = last.current;
    if (from === value) return;
    const began = Date.now();
    let frame = requestAnimationFrame(function next() {
      const share = Math.min(1, (Date.now() - began) / COUNT_MS);
      last.current = share === 1 ? value : from + (value - from) * (1 - (1 - share) ** 3);
      setShown(last.current);
      if (share < 1) frame = requestAnimationFrame(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [still, value]);
  return still ? value : shown;
}

/** A number that counts to its value. A screen reader only gets the value itself. */
export function Count({
  value,
  start = value,
  format,
  className,
}: {
  value: number;
  start?: number;
  format: (value: number) => string;
  className: string;
}) {
  const shown = useCount(value, start);
  return (
    <Text
      accessibilityLabel={format(value)}
      style={{ fontVariant: ["tabular-nums"] }}
      className={className}
    >
      {format(shown)}
    </Text>
  );
}
