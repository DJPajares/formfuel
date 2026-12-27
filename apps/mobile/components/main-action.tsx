import type { LucideIcon } from "lucide-react-native";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  use,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  View,
} from "react-native";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { useBeside } from "./breakpoints";
import { Button } from "./button";

type Action = {
  icon: LucideIcon;
  /** Its icon filled in, for one that starts something. */
  solid?: boolean;
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
};
type Box = ComponentRef<typeof View>;

/** How far a page with a floating action ends above the bottom. */
export const FLOATING = 64;

/** Knows whether the page's own button is in view. */
function createWatch(tell: (gone: boolean) => void) {
  let origin: Box | null = null;
  let anchor: Box | null = null;
  let middle: number | null = null;
  let offset = 0;
  let height = 0;
  let covered = 0;
  const check = () => {
    if (middle === null || height === 0) return;
    tell(middle < offset || middle > offset + height - covered);
  };
  /** Where the button is in the page. It moves with what is above it, not with the scrolling. */
  const place = () => {
    if (!anchor || !origin) return;
    const button = anchor;
    button.measureLayout(origin, (_x, y, _width, tall) => {
      if (button !== anchor) return;
      middle = y + tall / 2;
      check();
    });
  };
  return {
    /** For the view around all of the page's content. */
    origin: (next: Box | null) => {
      origin = next;
      place();
    },
    anchor: (next: Box | null) => {
      anchor = next;
      middle = null;
      if (next) place();
      else tell(false);
    },
    place,
    /** The list was made anew, at its top. */
    restart: () => {
      offset = 0;
      check();
    },
    /** The bottom bar lies over this much of the page. */
    cover: (next: number) => {
      covered = next;
      check();
    },
    /** For the page's scroll view or list. */
    scroll: {
      scrollEventThrottle: 16,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset = nativeEvent.contentOffset.y;
        check();
      },
      onLayout: ({ nativeEvent }: LayoutChangeEvent) => {
        height = nativeEvent.layout.height;
        check();
      },
      onContentSizeChange: place,
    },
  };
}
type Watch = ReturnType<typeof createWatch>;

const Slot = createContext<{ watch: Watch; setAction: (action: Action | null) => void } | null>(
  null,
);

/** Lets a page's MainAction float over it. For the page's scroll view, and FloatingLayer around it. */
export function useFloatingAction() {
  const [gone, setGone] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [slot] = useState(() => ({ watch: createWatch(setGone), setAction }));
  return { slot, action, shown: gone };
}

/** Around the page's scroll view: its action floats over the bottom corner. */
export function FloatingLayer({
  floating: { slot, action, shown },
  bottom,
  children,
}: {
  floating: ReturnType<typeof useFloatingAction>;
  /** How much of the page its bottom bar covers. */
  bottom: number;
  children: ReactNode;
}) {
  useEffect(() => slot.watch.cover(bottom), [slot, bottom]);
  return (
    <Slot value={slot}>
      <View className="flex-1">
        {children}
        {action && <FloatingButton action={action} shown={shown} bottom={bottom} />}
      </View>
    </Slot>
  );
}

function FloatingButton({
  action,
  shown,
  bottom,
}: {
  action: Action;
  shown: boolean;
  bottom: number;
}) {
  const still = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const move = Animated.spring(progress, {
      toValue: shown ? 1 : 0,
      damping: 22,
      stiffness: 260,
      mass: 0.9,
      overshootClamping: !shown,
      useNativeDriver: true,
    });
    if (still) progress.setValue(shown ? 1 : 0);
    else move.start();
    return () => move.stop();
  }, [progress, shown, still]);
  return (
    <Animated.View
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      className="absolute right-4"
      style={{
        bottom: bottom + 16,
        opacity: progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, 1],
          extrapolate: "clamp",
        }),
        transform: [
          { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) },
          { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) },
        ],
      }}
    >
      <Button hero floating {...action} />
    </Animated.View>
  );
}

/**
 * Around the page's one main button. On a phone the action also floats over the page, above the
 * bottom bar, while this button is out of view: the bar itself never holds actions.
 */
export function MainAction({
  icon,
  solid = false,
  label,
  accessibilityLabel,
  onPress,
  className,
  children,
}: Action & { className?: string; children: ReactNode }) {
  const slot = use(Slot);
  const phone = !useBeside();
  const press = useRef(onPress);
  useEffect(() => {
    press.current = onPress;
  });
  useEffect(() => {
    if (!slot || !phone) return;
    slot.setAction({
      icon,
      solid,
      label,
      accessibilityLabel,
      onPress: () => press.current(),
    });
    return () => slot.setAction(null);
  }, [slot, phone, icon, solid, label, accessibilityLabel]);
  return (
    // Not collapsed, or Android has nothing to measure.
    <View
      ref={slot?.watch.anchor}
      onLayout={slot?.watch.place}
      collapsable={false}
      className={className}
    >
      {children}
    </View>
  );
}
