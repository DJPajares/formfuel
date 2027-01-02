import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  RefreshControl,
  ScrollView,
  TextInput,
  View,
} from "react-native";
import { usePageInsets } from "../lib/page-insets";
import { useScrollbar } from "../lib/use-scrollbar";
import { useColors } from "./colors";
import { FLOATING, FloatingLayer, useFloatingAction } from "./main-action";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";

/** Extra breathing room kept between a focused input and the top of the Android keyboard. */
const KEYBOARD_CLEARANCE = 24;
/** Fallback delay if ScrollView's height was already shrunk before keyboardDidShow fired. */
const SCROLL_FALLBACK_MS = 120;

/**
 * On Android edge-to-edge, ScrollView does not automatically scroll a focused input above the IME
 * after KeyboardAvoidingView shrinks the viewport. Wait for the shrunk ScrollView layout (with a
 * fallback when the height did not change), then measure the focused input and scroll it up.
 */
function useAndroidScrollFocusedIntoView(
  scrollViewRef: { current: ComponentRef<typeof ScrollView> | null },
  contentRef: { current: ComponentRef<typeof View> | null },
  scrollYRef: { current: number },
) {
  const pendingKeyboardTopRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef<number | null>(null);

  const cancelPending = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
  }, []);

  const scrollFocusedIntoView = useCallback(
    (keyboardTop: number) => {
      const focused = TextInput.State.currentlyFocusedInput();
      const scrollView = scrollViewRef.current;
      const content = contentRef.current;
      if (!focused || !scrollView || !content) return;
      // Verify the focused input belongs to this Screen (not a Modal or background tab).
      focused.measureLayout(
        content,
        () => {
          scrollView.measureInWindow((_sx, svY, _sw, svHeight) => {
            const visibleBottom =
              svHeight > 0 ? Math.min(keyboardTop, svY + svHeight) : keyboardTop;
            focused.measureInWindow((_x, y, _width, height) => {
              const overlap = y + height + KEYBOARD_CLEARANCE - visibleBottom;
              if (overlap > 0) {
                scrollView.scrollTo({
                  y: Math.max(0, scrollYRef.current + overlap),
                  animated: true,
                });
              }
            });
          });
        },
        () => undefined,
      );
    },
    [scrollViewRef, contentRef, scrollYRef],
  );

  const onScrollViewLayout = useCallback(() => {
    if (Platform.OS !== "android" || pendingKeyboardTopRef.current === null) return;
    const keyboardTop = pendingKeyboardTopRef.current;
    pendingKeyboardTopRef.current = null;
    cancelPending();
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      scrollFocusedIntoView(keyboardTop);
    });
  }, [cancelPending, scrollFocusedIntoView]);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      if (!keyboardTop) return;
      cancelPending();
      pendingKeyboardTopRef.current = keyboardTop;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (pendingKeyboardTopRef.current === null) return;
        const top = pendingKeyboardTopRef.current;
        pendingKeyboardTopRef.current = null;
        scrollFocusedIntoView(top);
      }, SCROLL_FALLBACK_MS);
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      pendingKeyboardTopRef.current = null;
      cancelPending();
    });
    return () => {
      show.remove();
      hide.remove();
      pendingKeyboardTopRef.current = null;
      cancelPending();
    };
  }, [cancelPending, scrollFocusedIntoView]);

  return onScrollViewLayout;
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
  const scrollViewRef = useRef<ComponentRef<typeof ScrollView> | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const scrollYRef = useRef(0);
  const onScrollViewLayout = useAndroidScrollFocusedIntoView(scrollViewRef, contentRef, scrollYRef);
  const { watch } = main.slot;
  const scroll = scroller ? scroller.props : watch.scroll;
  const merged = shadow.merge(scroll);
  const bottom = footer ? 0 : insets.bottom;
  const setScrollViewRef = useCallback(
    (node: ComponentRef<typeof ScrollView> | null) => {
      scrollViewRef.current = node;
      if (scroller) scroller.props.ref(node);
    },
    [scroller],
  );
  const setContentRef = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      contentRef.current = node;
      watch.origin(node);
    },
    [watch],
  );
  return (
    <Frame>
      {/* Edge-to-edge Android needs KeyboardAvoidingView to shrink the ScrollView above the IME. */}
      <KeyboardAvoidingView
        enabled={Platform.OS === "android"}
        behavior={Platform.OS === "android" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <FloatingLayer floating={main} bottom={bottom}>
          <ScrollShadow shadow={shadow} size={48} className="flex-1">
            <ScrollView
              {...bar}
              {...scroll}
              {...merged}
              ref={setScrollViewRef}
              onLayout={(event) => {
                merged.onLayout(event);
                onScrollViewLayout();
              }}
              onScroll={(event) => {
                scrollYRef.current = event.nativeEvent.contentOffset.y;
                merged.onScroll(event);
              }}
              className="flex-1"
              keyboardShouldPersistTaps="handled"
              // iOS adjusts insets automatically; Android uses KeyboardAvoidingView + scroll-into-view.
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
                ref={setContentRef}
                collapsable={false}
                className={`${PAGE} gap-4 md:gap-6`}
                style={{
                  paddingBottom: bottom + 32 + (floating || main.action ? FLOATING : 0),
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
      </KeyboardAvoidingView>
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
