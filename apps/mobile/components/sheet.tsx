import X from "lucide-react-native/icons/x";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useResolveClassNames } from "uniwind";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { RAIL_WIDTH } from "./breakpoints";
import { IconButton } from "./button";

/** Pulled down by this share of its height, or flicked, a sheet closes. */
const CLOSE_SHARE = 0.25;
const FLICK = 0.8;

type Around = {
  onClose: () => void;
  still: boolean;
  /** At the bottom of a phone, not in the middle of a tablet. */
  low: boolean;
};

/** Slides a sheet in, out, and along with a finger on its top. */
function createSlide(start: number) {
  const y = new Animated.Value(start);
  let around: Around = { onClose: () => undefined, still: true, low: true };
  let tall = 0;
  let closing = false;
  let back: ReturnType<typeof setTimeout> | undefined;

  function toPlace() {
    if (around.still) return y.setValue(0);
    Animated.spring(y, { toValue: 0, speed: 18, bounciness: 0, useNativeDriver: true }).start();
  }
  function closed() {
    around.onClose();
    // Still here after that: the parent keeps it open, say while it saves.
    back = setTimeout(() => {
      closing = false;
      toPlace();
    }, 50);
  }
  function close() {
    if (closing) return;
    closing = true;
    if (around.still || !around.low) return closed();
    Animated.timing(y, {
      toValue: tall || start,
      duration: 180,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(closed);
  }

  return {
    y,
    close,
    update: (next: Around) => {
      around = next;
    },
    gone: () => clearTimeout(back),
    onHeight(next: number) {
      const first = tall === 0;
      tall = next;
      if (!first) return;
      if (!around.still && around.low) y.setValue(next);
      toPlace();
    },
    pan: PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) =>
        !closing && dy > 6 && dy > Math.abs(dx),
      onPanResponderMove: (_event, { dy }) => y.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_event, { dy, vy }) =>
        dy > tall * CLOSE_SHARE || (vy > FLICK && dy > 0) ? close() : toPlace(),
      onPanResponderTerminate: toPlace,
    }).panHandlers,
  };
}

function useSlide(onClose: () => void) {
  const still = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const low = width < RAIL_WIDTH;
  // From below on a phone. In the middle of a tablet it only rises a little.
  const [slide] = useState(() => createSlide(still ? 0 : low ? height : 40));
  // Before the first layout is told.
  useLayoutEffect(() => slide.update({ onClose, still, low }));
  useEffect(() => slide.gone, [slide]);
  return { ...slide, low, height };
}

/** A sheet from the bottom on phones, where pulling its top down closes it, and in the middle on tablets. */
export function Sheet({
  title,
  description,
  closeLabel,
  tall = false,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  closeLabel: string;
  /** Always as high as it can be, for a list that changes length as it is searched. */
  tall?: boolean;
  onClose: () => void;
  /** A `SheetBody`, then its actions, which stay in thumb reach. */
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { y, low, height, close, pan, onHeight } = useSlide(onClose);
  /** The screen behind gets lighter as the sheet goes down. */
  const dim = y.interpolate({
    inputRange: [0, height * 0.6],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const box = useResolveClassNames(
    `${tall ? "h-[92%]" : "max-h-[92%]"} w-full max-w-xl gap-3 rounded-t-3xl bg-surface p-4 md:rounded-3xl`,
  );
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={close}
    >
      {/* Edge to edge, Android doesn't make room for the keyboard by itself. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="flex-1 items-center justify-end md:justify-center">
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: "rgba(0, 0, 0, 0.6)",
              opacity: dim,
            }}
          />
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={close}
            className="absolute inset-0"
          />
          <Animated.View
            onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
            style={[box, { paddingBottom: insets.bottom + 16, transform: [{ translateY: y }] }]}
          >
            <View {...(low && pan)} className="-mx-4 -mt-4 flex-row items-start gap-2 px-4 pt-4">
              {low && (
                <View className="absolute inset-x-0 top-1.5 items-center">
                  <View className="h-1 w-10 rounded-full bg-muted-foreground/40" />
                </View>
              )}
              <View className="flex-1 gap-1">
                <Text accessibilityRole="header" className="text-xl font-bold text-foreground">
                  {title}
                </Text>
                {description && (
                  <Text className="text-sm text-muted-foreground">{description}</Text>
                )}
              </View>
              <IconButton icon={X} label={closeLabel} onPress={close} />
            </View>
            {children}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The part of a sheet that scrolls when it is too tall. */
export function SheetBody({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      className="shrink grow-0"
      contentContainerClassName="gap-3"
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}
