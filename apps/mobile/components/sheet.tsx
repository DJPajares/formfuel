import X from "lucide-react-native/icons/x";
import { createContext, type ReactNode, use, useEffect, useLayoutEffect, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  type FlatListProps,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { Text } from "./text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useResolveClassNames } from "uniwind";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { useScrollbar } from "../lib/use-scrollbar";
import { RAIL_WIDTH } from "./breakpoints";
import { IconButton } from "./button";
import { BackRow } from "./page-title";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";

/** Pulled down by this share of its height, or flicked, a sheet closes. */
const CLOSE_SHARE = 0.25;
const FLICK = 0.8;

type Around = {
  onClose: () => void;
  still: boolean;
  /** At the bottom of a phone, not in the middle of a tablet. */
  low: boolean;
};

/** Slides a sheet in, out, and along with a finger that pulls it down. */
function createSlide(start: number) {
  const y = new Animated.Value(start);
  let around: Around = { onClose: () => undefined, still: true, low: true };
  let tall = 0;
  // A pull on content that scrolls belongs to the content: Android takes it before JavaScript can.
  let content = 0;
  let room = 0;
  let scrolls = false;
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
    /** Before the list hears of the touch, if it is on the list at all. */
    onTouch: () => {
      scrolls = false;
    },
    list: {
      onTouchStart: () => {
        scrolls = content > room + 1;
      },
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        room = nativeEvent.layout.height;
      },
      onContentSizeChange: (_width: number, height: number) => {
        content = height;
      },
    },
    onHeight(next: number) {
      const first = tall === 0;
      tall = next;
      if (!first) return;
      if (!around.still && around.low) y.setValue(next);
      toPlace();
    },
    pan: PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) =>
        around.low && !closing && !scrolls && dy > 5 && dy > Math.abs(dx),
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

const SheetScroll = createContext<ReturnType<typeof createSlide>["list"] | null>(null);

/** Takes a touch that no button wants. Else the Modal does, and the sheet is never asked to move. */
const hold = () => true;

/**
 * A sheet from the bottom on phones, where pulling its top down closes it. On tablets it is in the
 * middle, or along the right side.
 */
export function Sheet({
  title,
  description,
  kicker,
  back,
  closeLabel,
  tall = false,
  side = false,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  /** A line above the title. */
  kicker?: string;
  /** For a page inside the sheet: a way back in place of the title, and what Android's Back does. */
  back?: { label: string; onPress: () => void } | null;
  closeLabel: string;
  /** Always as high as it can be, for a list that changes length as it is searched. */
  tall?: boolean;
  /** Along the right side on tablets, for a list and its details side by side. */
  side?: boolean;
  onClose: () => void;
  /** A `SheetBody`, then its actions, which stay in thumb reach. */
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { y, low, height, close, pan, onHeight, onTouch, list } = useSlide(onClose);
  /** The screen behind gets lighter as the sheet goes down. */
  const dim = y.interpolate({
    inputRange: [0, height * 0.6],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const beside = side && !low;
  const box = useResolveClassNames(
    beside
      ? "h-full w-full max-w-3xl border-l border-border bg-surface-raised p-4 lg:max-w-4xl"
      : `${tall ? "h-[92%]" : "max-h-[92%]"} w-full max-w-xl rounded-t-3xl bg-surface-raised p-4 md:rounded-3xl`,
  );
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="fade"
      onRequestClose={back ? back.onPress : close}
    >
      {/* Edge to edge, Android doesn't make room for the keyboard by itself. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View
          className={`flex-1 ${beside ? "items-end" : "items-center justify-end md:justify-center"}`}
        >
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
            {...pan}
            onTouchStartCapture={onTouch}
            onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
            style={[
              box,
              { paddingBottom: insets.bottom + 16 },
              beside && { paddingTop: insets.top + 16, paddingRight: insets.right + 16 },
              { transform: [beside ? { translateX: y } : { translateY: y }] },
            ]}
          >
            <View
              onStartShouldSetResponder={hold}
              className={`shrink gap-3 ${tall || beside ? "flex-1" : ""}`}
            >
              {low && (
                <View className="absolute inset-x-0 -top-2.5 items-center">
                  <View className="h-1 w-10 rounded-full bg-muted-foreground/40" />
                </View>
              )}
              <View className="flex-row items-start gap-2">
                <View className="flex-1 gap-1">
                  {back ? (
                    <BackRow label={back.label} onPress={back.onPress} />
                  ) : (
                    <>
                      {kicker && (
                        <Text className="text-sm font-semibold text-primary">{kicker}</Text>
                      )}
                      <Text
                        accessibilityRole="header"
                        className={`text-foreground ${kicker ? "text-xl font-bold" : "text-lg font-semibold"}`}
                      >
                        {title}
                      </Text>
                      {description && (
                        <Text className="text-sm text-muted-foreground">{description}</Text>
                      )}
                    </>
                  )}
                </View>
                <IconButton icon={X} label={closeLabel} onPress={close} />
              </View>
              <SheetScroll value={list}>{children}</SheetScroll>
            </View>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The part of a sheet that scrolls when it is too tall. While it isn't, it can be pulled down too. */
export function SheetBody({ fill = false, children }: { fill?: boolean; children: ReactNode }) {
  const sheetScroll = use(SheetScroll);
  const shadow = useScrollShadow();
  return (
    <ScrollShadow
      shadow={shadow}
      color="surface-raised"
      className={fill ? "flex-1" : "shrink grow-0"}
    >
      <ScrollView
        {...useScrollbar()}
        {...sheetScroll}
        {...shadow.merge(sheetScroll)}
        className={fill ? "flex-1" : "shrink grow-0"}
        contentContainerClassName="gap-3"
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </ScrollShadow>
  );
}

/** What a sheet's list leads to, under a line: what is picked, and the button for it. */
export function SheetFooter({ children }: { children: ReactNode }) {
  return <View className="-mx-4 gap-3 border-t border-border px-4 pt-3">{children}</View>;
}

/** The same for a long list, in a tall sheet. */
export function SheetList<T>(props: FlatListProps<T>) {
  const sheetScroll = use(SheetScroll);
  const shadow = useScrollShadow();
  return (
    <ScrollShadow shadow={shadow} color="surface-raised" className="flex-1">
      <FlatList
        {...props}
        {...useScrollbar()}
        {...sheetScroll}
        {...shadow.merge(sheetScroll, props)}
        className="flex-1"
        keyboardShouldPersistTaps="handled"
      />
    </ScrollShadow>
  );
}
