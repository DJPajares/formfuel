import X from "lucide-react-native/icons/x";
import { createContext, type ReactNode, use, useEffect, useLayoutEffect, useState } from "react";
import {
  Animated,
  Easing,
  FlatList,
  type FlatListProps,
  KeyboardAvoidingView,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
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
import { useScrollbar } from "../lib/use-scrollbar";
import { RAIL_WIDTH } from "./breakpoints";
import { IconButton } from "./button";

/** Pulled down by this share of its height, or flicked, a sheet closes. */
const CLOSE_SHARE = 0.25;
const FLICK = 0.5;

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
  /** How far the sheet's list is scrolled: only from its top does a pull move the sheet. */
  let offset = 0;
  let fromTop = false;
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
    list: {
      onOpen: () => {
        offset = 0;
      },
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset = nativeEvent.contentOffset.y;
      },
      onBegin: () => {
        fromTop = offset <= 0; console.log('ZZ begin', offset);
      },
      // Android gives a quick flick to the list before the sheet hears of it.
      onEnd: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        console.log('ZZ end', JSON.stringify(nativeEvent), fromTop, offset);
        const flicked = Math.abs(nativeEvent.velocity?.y ?? 0) > FLICK;
        if (around.low && fromTop && offset <= 0 && flicked) close();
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
      onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) => (console.log('ZZ move', dy.toFixed(1), offset, around.low, closing), true) &&
        around.low && !closing && offset <= 0 && dy > 5 && dy > Math.abs(dx),
      onPanResponderMove: (_event, { dy }) => y.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_event, { dy, vy }) =>
        dy > tall * CLOSE_SHARE || (vy > FLICK && dy > 0) ? close() : toPlace(),
      onPanResponderTerminate: () => { console.log('ZZ term'); toPlace(); },
      onPanResponderGrant: () => console.log('ZZ grant'),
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

/** For a list in a sheet, so that pulling it down from its top moves the sheet. */
function useSheetScroll() {
  const list = use(SheetScroll);
  const bar = useScrollbar();
  // Another list may have been here, scrolled down.
  useEffect(() => list?.onOpen(), [list]);
  return {
    ...bar,
    scrollEventThrottle: 16,
    onScroll: list?.onScroll,
    onScrollBeginDrag: () => {
      bar.onScrollBeginDrag();
      list?.onBegin();
    },
    onScrollEndDrag: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      bar.onScrollEndDrag();
      list?.onEnd(event);
    },
  };
}

/** Takes a touch that no button wants. Else the Modal does, and the sheet is never asked to move. */
const hold = () => true;

/** A sheet from the bottom on phones, where pulling it down closes it, and in the middle on tablets. */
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
  const { y, low, height, close, pan, onHeight, list } = useSlide(onClose);
  /** The screen behind gets lighter as the sheet goes down. */
  const dim = y.interpolate({
    inputRange: [0, height * 0.6],
    outputRange: [1, 0],
    extrapolate: "clamp",
  });
  const box = useResolveClassNames(
    `${tall ? "h-[92%]" : "max-h-[92%]"} w-full max-w-xl rounded-t-3xl bg-surface p-4 md:rounded-3xl`,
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
            {...pan}
            onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}
            style={[box, { paddingBottom: insets.bottom + 16, transform: [{ translateY: y }] }]}
          >
            <View
              onStartShouldSetResponder={hold}
              className={`gap-3 ${tall ? "flex-1" : "shrink"}`}
            >
              {low && (
                <View className="absolute inset-x-0 -top-2.5 items-center">
                  <View className="h-1 w-10 rounded-full bg-muted-foreground/40" />
                </View>
              )}
              <View className="flex-row items-start gap-2">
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
              <SheetScroll value={list}>{children}</SheetScroll>
            </View>
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The part of a sheet that scrolls when it is too tall. */
export function SheetBody({ fill = false, children }: { fill?: boolean; children: ReactNode }) {
  return (
    <ScrollView
      {...useSheetScroll()}
      className={fill ? "flex-1" : "shrink grow-0"}
      contentContainerClassName="gap-3"
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/** The same for a long list, in a tall sheet. */
export function SheetList<T>(props: FlatListProps<T>) {
  return (
    <FlatList
      {...props}
      {...useSheetScroll()}
      className="flex-1"
      keyboardShouldPersistTaps="handled"
    />
  );
}
