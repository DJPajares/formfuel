import { type ComponentRef, type ReactNode, useEffect, useState } from "react";
import {
  Keyboard,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import { usePageInsets } from "../lib/page-insets";
import { useScrollbar } from "../lib/use-scrollbar";
import { useColors } from "./colors";
import { FLOATING, FloatingLayer, useFloatingAction } from "./main-action";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";

/** Android edge-to-edge doesn't always shrink ScrollView for the IME; track its height explicitly. */
function useAndroidKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      setHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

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

/** How wide a page is and what is around it, as on the web: 1200 px of content at most. */
export const PAGE = "w-full max-w-[1280px] self-center px-4 pt-4 md:px-6 md:pt-6 lg:px-10 lg:pt-8";

/** A scrolling screen inside the phone's safe area, with a readable width on tablets. */
export function Screen({
  children,
  footer,
  narrow = false,
  refreshing,
  onRefresh,
  scroller,
  floating,
}: {
  children: ReactNode;
  /** Stays at the bottom, in thumb reach. */
  footer?: ReactNode;
  /** The footer of a workout. */
  narrow?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  scroller?: Scroller;
  /**
   * The page's one action, always over its bottom corner. The page ends early enough to clear it.
   * One that also has a button in the page is a MainAction there instead (not
   * together with `scroller`).
   */
  floating?: ReactNode;
}) {
  const insets = usePageInsets();
  const colors = useColors();
  const bar = useScrollbar();
  const main = useFloatingAction();
  const shadow = useScrollShadow();
  const keyboardHeight = useAndroidKeyboardHeight();
  const { watch } = main.slot;
  const scroll = scroller ? scroller.props : watch.scroll;
  const bottom = footer ? 0 : insets.bottom;
  return (
    <Frame>
      <FloatingLayer floating={main} bottom={bottom}>
        <ScrollShadow shadow={shadow} size={48} className="flex-1">
          <ScrollView
            {...bar}
            {...scroll}
            {...shadow.merge(scroll)}
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            // iOS adjusts insets automatically; Android uses keyboardHeight padding below.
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
            <View
              ref={watch.origin}
              collapsable={false}
              className={`${PAGE} gap-4 md:gap-6`}
              style={{
                paddingBottom:
                  bottom + 32 + keyboardHeight + (floating || main.action ? FLOATING : 0),
              }}
            >
              {children}
            </View>
          </ScrollView>
        </ScrollShadow>
        {floating && (
          <View
            pointerEvents="box-none"
            className="absolute right-4 md:right-6"
            style={{ bottom: bottom + 16 }}
          >
            {floating}
          </View>
        )}
      </FloatingLayer>
      {footer && (
        <Dock narrow={narrow} bottom={insets.bottom}>
          {footer}
        </Dock>
      )}
    </Frame>
  );
}

/** Keeps a screen inside the phone's safe area, for one that scrolls a list of its own. */
export function Frame({ children }: { children: ReactNode }) {
  const insets = usePageInsets();
  return (
    <View
      className="flex-1 bg-background"
      style={{
        paddingTop: insets.top,
        paddingRight: insets.right,
        paddingLeft: insets.left,
      }}
    >
      {children}
    </View>
  );
}

/** The bar under a scrolling screen that holds its main action. */
export function Dock({
  bottom,
  narrow = false,
  children,
}: {
  bottom: number;
  /** For a workout: its few actions in the middle, and no line over them. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      className={`bg-background ${narrow ? "" : "border-t border-border"}`}
      style={{ paddingBottom: bottom }}
    >
      <View
        className={`w-full self-center px-4 md:px-6 ${
          narrow ? "max-w-2xl gap-2.5 pt-2 pb-3" : "max-w-[1280px] gap-3 py-3 lg:px-10"
        }`}
      >
        {children}
      </View>
    </View>
  );
}
