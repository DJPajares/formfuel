import GripVertical from "lucide-react-native/icons/grip-vertical";
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { useColors } from "../colors";
import type { Scroller } from "../screen";

/** This close to the top or bottom of the screen, a held row scrolls it. */
const EDGE = 72;
/** The most it scrolls in one step, at the very edge. */
const STEP = 14;
const EVERY_MS = 16;

type Drag = { from: number; to: number; y: Animated.Value };

/** Dragging one row of a list to another place, by its grip. `onDrop` gets its new index. */
export function useDragOrder(scroller: Scroller, onDrop: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [rows] = useState(() => new Map<number, ComponentRef<typeof View>>());
  return {
    drag,
    row: (index: number) => (view: ComponentRef<typeof View> | null) => {
      if (view) rows.set(index, view);
      else rows.delete(index);
    },
    rows,
    onDrag: setDrag,
    onDrop,
    scroller,
  };
}
export type DragOrder = ReturnType<typeof useDragOrder>;

/** A row that can be dragged, with a line where it, or the one being dragged, would land. */
export function DragRow({
  index,
  order: { drag, row },
  children,
}: {
  index: number;
  order: DragOrder;
  children: ReactNode;
}) {
  const held = drag?.from === index;
  const lands = drag !== null && !held && drag.to === index;
  return (
    <Animated.View
      ref={row(index)}
      collapsable={false}
      style={
        held && { transform: [{ translateY: drag.y }], zIndex: 10, elevation: 10, opacity: 0.9 }
      }
    >
      {children}
      {lands && (
        <View
          className={`absolute inset-x-0 h-1 rounded-full bg-primary ${drag.to < drag.from ? "-top-1.5" : "-bottom-1.5"}`}
        />
      )}
    </Animated.View>
  );
}

/** What the finger holds. Hidden from screen readers, which use the move buttons beside it. */
export function DragGrip({ index, order }: { index: number; order: DragOrder }) {
  const colors = useColors();
  const { rows, onDrag, onDrop, scroller } = order;
  /** Where the finger and the screen started, and the middle of each row then, by index. */
  const held = useRef<{
    y: number;
    offset: number;
    finger: number;
    edges: { top: number; bottom: number };
    middles: Map<number, number>;
    drag: Drag;
    timer: ReturnType<typeof setInterval>;
  } | null>(null);

  /** Moves the row to the finger, also when the screen scrolled under it. */
  function follow() {
    const now = held.current;
    if (!now) return;
    const by = now.finger - now.y + scroller.offset() - now.offset;
    now.drag.y.setValue(by);
    const middle = now.middles.get(index);
    if (middle === undefined) return;
    const to = [...now.middles].filter(([at, one]) => at !== index && one < middle + by).length;
    if (to === now.drag.to) return;
    now.drag = { ...now.drag, to };
    onDrag(now.drag);
  }

  /** Near the top or bottom of the screen: goes on to the rows out of view. */
  function scrollOn() {
    const now = held.current;
    if (!now) return;
    const { top, bottom } = now.edges;
    const past = Math.max(0, now.finger - (bottom - EDGE)) - Math.max(0, top + EDGE - now.finger);
    if (past === 0 || bottom <= top) return;
    const step = Math.max(-1, Math.min(1, past / EDGE)) * STEP;
    if (scroller.by(step)) follow();
  }

  function letGo() {
    const now = held.current;
    if (now) clearInterval(now.timer);
    held.current = null;
    onDrag(null);
    return now?.drag.to ?? index;
  }

  useEffect(
    () => () => {
      if (held.current) clearInterval(held.current.timer);
    },
    [],
  );

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // The screen doesn't scroll by the finger while a row is held.
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent }) => {
        const middles = new Map<number, number>();
        for (const [at, row] of rows) {
          row.measureInWindow((_x, top, _w, height) => middles.set(at, top + height / 2));
        }
        const edges = { top: 0, bottom: 0 };
        scroller.measure((top, bottom) => {
          edges.top = top;
          edges.bottom = bottom;
        });
        const drag = { from: index, to: index, y: new Animated.Value(0) };
        if (held.current) clearInterval(held.current.timer);
        held.current = {
          y: nativeEvent.pageY,
          offset: scroller.offset(),
          finger: nativeEvent.pageY,
          edges,
          middles,
          drag,
          timer: setInterval(scrollOn, EVERY_MS),
        };
        onDrag(drag);
      }}
      onResponderMove={({ nativeEvent }) => {
        if (!held.current) return;
        held.current.finger = nativeEvent.pageY;
        follow();
      }}
      onResponderRelease={() => {
        const to = letGo();
        if (to !== index) onDrop(index, to);
      }}
      onResponderTerminate={letGo}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="size-12 items-center justify-center"
    >
      <GripVertical size={22} color={colors["muted-foreground"]} />
    </View>
  );
}
