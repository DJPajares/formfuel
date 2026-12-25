import GripVertical from "lucide-react-native/icons/grip-vertical";
import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import { Animated, View } from "react-native";
import { useColors } from "../colors";

type Drag = { from: number; to: number; y: Animated.Value };

/** Dragging one row of a list to another place, by its grip. `onDrop` gets its new index. */
export function useDragOrder(onDrop: (from: number, to: number) => void) {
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
  const { drag, rows, onDrag, onDrop } = order;
  /** Where the finger started, and the middle of each row then, by index. */
  const start = useRef({ y: 0, middles: new Map<number, number>() });
  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // The screen doesn't scroll while a row is held.
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent }) => {
        const middles = new Map<number, number>();
        for (const [at, row] of rows) {
          row.measureInWindow((_x, top, _w, height) => middles.set(at, top + height / 2));
        }
        start.current = { y: nativeEvent.pageY, middles };
        onDrag({ from: index, to: index, y: new Animated.Value(0) });
      }}
      onResponderMove={({ nativeEvent }) => {
        if (!drag) return;
        const { y, middles } = start.current;
        const by = nativeEvent.pageY - y;
        drag.y.setValue(by);
        const middle = middles.get(index);
        if (middle === undefined) return;
        const above = [...middles].filter(([at, one]) => at !== index && one < middle + by);
        if (above.length !== drag.to) onDrag({ ...drag, to: above.length });
      }}
      onResponderRelease={() => {
        onDrag(null);
        if (drag && drag.to !== index) onDrop(index, drag.to);
      }}
      onResponderTerminate={() => onDrag(null)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="size-12 items-center justify-center"
    >
      <GripVertical size={22} color={colors["muted-foreground"]} />
    </View>
  );
}
