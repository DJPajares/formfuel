import { type ComponentRef, type ReactNode, useState } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScrollbar } from "../lib/use-scrollbar";
import { RAIL_WIDTH } from "./breakpoints";
import { useColors } from "./colors";

/** Knows where a screen is scrolled to, and scrolls it from its content. */
function createScroller() {
  let view: ComponentRef<typeof ScrollView> | null = null;
  let offset = 0;
  let content = 0;
  let height = 0;
  return {
    /** For the screen's own scroll view. */
    props: {
      ref: (next: ComponentRef<typeof ScrollView> | null) => {
        view = next;
      },
      scrollEventThrottle: 16,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset = nativeEvent.contentOffset.y;
      },
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        height = nativeEvent.layout.height;
      },
      onContentSizeChange: (_width: number, next: number) => {
        content = next;
      },
    },
    offset: () => offset,
    /** Where its top and bottom are in the window. */
    measure: (done: (top: number, bottom: number) => void) =>
      view?.measureInWindow((_x, top, _width, tall) => done(top, top + tall)),
    /** Scrolls on by this much, as far as it goes. False when it was at its end already. */
    by(step: number): boolean {
      const next = Math.max(0, Math.min(content - height, offset + step));
      if (next === offset) return false;
      offset = next;
      view?.scrollTo({ y: next, animated: false });
      return true;
    },
  };
}
export type Scroller = ReturnType<typeof createScroller>;
export function useScroller(): Scroller {
  const [scroller] = useState(createScroller);
  return scroller;
}

/** A scrolling screen inside the phone's safe area, with a readable width on tablets. */
export function Screen({
  children,
  footer,
  inTabs = false,
  refreshing,
  onRefresh,
  scroller,
}: {
  children: ReactNode;
  /** Stays at the bottom, in thumb reach. */
  footer?: ReactNode;
  /** The tab bar covers one edge of the safe area: the bottom, or the left when it is a rail. */
  inTabs?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  scroller?: Scroller;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const rail = width >= RAIL_WIDTH;
  const bar = useScrollbar();
  const bottom = (inTabs && !rail) || footer ? 0 : insets.bottom;
  return (
    <Frame inTabs={inTabs}>
      <ScrollView
        {...bar}
        {...scroller?.props}
        className="flex-1"
        contentContainerClassName="w-full max-w-5xl gap-4 self-center px-4 pt-4 md:px-8"
        contentContainerStyle={{ paddingBottom: bottom + 32 }}
        keyboardShouldPersistTaps="handled"
        // Android makes room for the keyboard by itself here; these are for iOS.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        refreshControl={
          onRefresh && (
            <RefreshControl
              refreshing={refreshing ?? false}
              onRefresh={onRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
              progressBackgroundColor={colors["surface-raised"]}
            />
          )
        }
      >
        {children}
      </ScrollView>
      {footer && <Dock bottom={inTabs && !rail ? 0 : insets.bottom}>{footer}</Dock>}
    </Frame>
  );
}

/** Keeps a screen inside the phone's safe area, for one that scrolls a list of its own. */
export function Frame({ inTabs = false, children }: { inTabs?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const rail = useWindowDimensions().width >= RAIL_WIDTH;
  return (
    <View
      className="flex-1 bg-background"
      style={{
        paddingTop: insets.top,
        paddingRight: insets.right,
        paddingLeft: inTabs && rail ? 0 : insets.left,
      }}
    >
      {children}
    </View>
  );
}

/** The bar under a scrolling screen that holds its main action. */
export function Dock({ bottom, children }: { bottom: number; children: ReactNode }) {
  return (
    <View className="border-t border-border bg-background" style={{ paddingBottom: bottom }}>
      <View className="w-full max-w-5xl gap-3 self-center px-4 py-3 md:px-8">{children}</View>
    </View>
  );
}
