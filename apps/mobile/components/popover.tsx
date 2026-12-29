import { type ComponentRef, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { Enter } from "./motion";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";

const GAP = 6;
const EDGE = 8;
/** With this much under the button, it opens there even when there is more above. */
const ROOM = 320;

type Spot = { left: number; top?: number; bottom?: number; room: number };

/** A small panel beside the button that opens it, for a short menu or a few settings. */
export function Popover({
  width,
  align = "start",
  renderButton,
  children,
}: {
  width: number;
  /** The side of the button it lines up with. */
  align?: "start" | "end";
  renderButton: (show: () => void, open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const t = useTranslations("States");
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    setSpot(null);
  };
  const wide = Math.min(width, window.width - EDGE * 2);

  // Where the button is, once it is asked to open.
  const { width: windowWidth, height: windowHeight } = window;
  useLayoutEffect(() => {
    if (!open) return;
    anchor.current?.measureInWindow((x, y, w, h) => {
      const start = align === "end" ? x + w - wide : x;
      const left = Math.max(EDGE, Math.min(start, windowWidth - wide - EDGE));
      const top = y + h + GAP;
      const under = windowHeight - insets.bottom - top - EDGE;
      const over = y - GAP - insets.top - EDGE;
      setSpot(
        under >= Math.min(over, ROOM)
          ? { left, top, room: under }
          : { left, bottom: windowHeight - y + GAP, room: over },
      );
    });
  }, [open, align, wide, windowWidth, windowHeight, insets.top, insets.bottom]);

  return (
    <>
      <View ref={anchor} collapsable={false}>
        {renderButton(() => setOpen(true), open)}
      </View>
      {spot && (
        <Modal
          transparent
          statusBarTranslucent
          navigationBarTranslucent
          animationType="none"
          supportedOrientations={["portrait", "landscape"]}
          onRequestClose={close}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("closeMenu")}
            onPress={close}
            className="absolute inset-0"
          />
          <View
            style={{
              position: "absolute",
              width: wide,
              left: spot.left,
              top: spot.top,
              bottom: spot.bottom,
            }}
          >
            <Enter
              y={spot.top === undefined ? 6 : -6}
              className="rounded-2xl border border-border bg-card shadow-xl"
            >
              <PopoverScroll maxHeight={spot.room}>{children(close)}</PopoverScroll>
            </Enter>
          </View>
        </Modal>
      )}
    </>
  );
}

function PopoverScroll({ maxHeight, children }: { maxHeight: number; children: ReactNode }) {
  const shadow = useScrollShadow();
  return (
    <ScrollShadow shadow={shadow} size={24} color="card" className="overflow-hidden rounded-2xl">
      <ScrollView
        {...shadow.scrollProps}
        alwaysBounceVertical={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight }}
      >
        {children}
      </ScrollView>
    </ScrollShadow>
  );
}
