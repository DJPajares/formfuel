import {
  isMuscle,
  MUSCLE_MAP_COMPACT_VIEWBOX,
  MUSCLE_MAP_SIDE,
  MUSCLE_MAP_SIDE_VIEWBOX,
  type MuscleMapBox,
  muscleMapPaths,
  muscleMapSideBox,
  type MuscleMapSide,
} from "@formfuel/shared";
import Maximize2 from "lucide-react-native/icons/maximize-2";
import X from "lucide-react-native/icons/x";
import {
  type ComponentRef,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useTranslations } from "use-intl";
import { useReducedMotion } from "../lib/use-reduced-motion";
import { useScrollbar } from "../lib/use-scrollbar";
import { useBeside } from "./breakpoints";
import { IconButton } from "./button";
import { Segments } from "./choices";
import { type Color, useColors } from "./colors";
import { CLOSE_VIEWBOX, MuscleFigure, MuscleTag } from "./muscle-figure";
import { Press } from "./press";
import { ScrollShadow, useScrollShadow } from "./scroll-shadow";
import { Text } from "./text";

const SIDES = ["front", "back"] as const;
const VIEWS = ["both", ...SIDES] as const;
type Side = (typeof VIEWS)[number];

/** Short enough to never wait for: the figure can be read while it still grows. */
const OPEN_MS = 260;
const CLOSE_MS = 220;
const FADE_MS = 140;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
/** Letting go closes after a pull this far down, or a flick. */
const PULL = 96;
const FLICK = 0.5;
/** Under the bodies, for their names. */
const LABELS = 28;
/** A phone on its side: the names go beside the figure. */
const SHORT = 512;

const fill = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

const to = (value: Animated.Value, toValue: number, duration: number) =>
  Animated.timing(value, { toValue, duration, easing: EASE, useNativeDriver: true });

/** From one number to another as a value goes from 0 to 1. */
const between = (value: Animated.Value, start: number, end: number) =>
  value.interpolate({ inputRange: [0, 1], outputRange: [start, end] });
const not = (value: Animated.Value) => between(value, 1, 0);

type Measure = (done: (box: MuscleMapBox) => void) => void;

/**
 * The muscle figure as a button: it grows out of its place into a large view with the muscles
 * named, full screen on a phone and a window in the middle of a tablet, and shrinks back into it.
 */
export function MuscleZoom({
  name,
  primary,
  secondary = [],
  large = false,
  className,
}: {
  /** The exercise or workout the muscles belong to. */
  name: string;
  primary: readonly string[];
  secondary?: readonly string[];
  /** With the fibres, where it is big enough to see them. */
  large?: boolean;
  /** Its size, about 4:3. */
  className: string;
}) {
  const t = useTranslations("MuscleZoom");
  const colors = useColors();
  const small = useRef<ComponentRef<typeof View>>(null);
  const [from, setFrom] = useState<MuscleMapBox | null>(null);
  const [away, setAway] = useState(false);
  if (![...primary, ...secondary].some(isMuscle)) return null;
  const measure: Measure = (done) =>
    small.current?.measureInWindow((x, y, width, height) => done({ x, y, width, height }));
  return (
    <>
      <Press
        accessibilityRole="button"
        accessibilityLabel={t("openFor", { name })}
        onPress={() => measure(setFrom)}
        className={`shrink-0 overflow-hidden rounded-xl active:opacity-80 ${className}`}
      >
        <View
          ref={small}
          collapsable={false}
          className="size-full"
          style={{ opacity: away ? 0 : 1 }}
        >
          <MuscleFigure large={large} primary={primary} secondary={secondary} />
        </View>
        <View
          className={`absolute items-center justify-center rounded-full border border-border bg-background ${
            large ? "top-2 right-2 size-8" : "top-0.5 right-0.5 size-5"
          }`}
        >
          <Maximize2 size={large ? 16 : 11} color={colors.foreground} />
        </View>
      </Press>
      {from && (
        <ZoomView
          name={name}
          primary={primary}
          secondary={secondary}
          from={from}
          viewBox={large ? CLOSE_VIEWBOX : MUSCLE_MAP_COMPACT_VIEWBOX}
          measure={measure}
          onAway={setAway}
          onClose={() => setFrom(null)}
        />
      )}
    </>
  );
}

/** What moves: all of it is on the native side, so a busy app doesn't make it stutter. */
function createMoves() {
  return {
    /** From the small figure's place, 0, to the large one's, 1. */
    open: new Animated.Value(0),
    /** The whole view, where nothing may move. */
    fade: new Animated.Value(0),
    /** From beside the other, 0, to alone and as large as fits, 1. */
    alone: { front: new Animated.Value(0), back: new Animated.Value(0) },
    drag: new Animated.ValueXY({ x: 0, y: 0 }),
    /** Passes over the worked muscles once they are in place. */
    shine: new Animated.Value(0),
  };
}

/** A finger that pulls the figure down takes it along, and lets it go to close it. */
function createPull({ drag }: ReturnType<typeof createMoves>) {
  let around = { close: () => {}, still: true };
  let inNames = false;
  let over = false;
  let content = 0;
  let room = 0;
  const back = () => {
    if (over) return;
    Animated.spring(drag, {
      toValue: { x: 0, y: 0 },
      speed: 24,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };
  return {
    update: (next: typeof around) => {
      around = next;
    },
    /** On its way out, the figure no longer listens to a finger, which would stop it there. */
    stop: () => {
      over = true;
    },
    /** Before the names hear of the touch, if it is on them at all. */
    onTouch: () => {
      inNames = false;
    },
    // Names that scroll keep their touches.
    names: {
      onTouchStart: () => {
        inNames = content > room + 1;
      },
      onLayout: ({ nativeEvent }: { nativeEvent: { layout: { height: number } } }) => {
        room = nativeEvent.layout.height;
      },
      onContentSizeChange: (_width: number, height: number) => {
        content = height;
      },
    },
    pan: PanResponder.create({
      // A Modal takes every touch that no view inside wants.
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: (_event, { dx, dy }) =>
        !inNames && dy > 5 && dy > Math.abs(dx),
      onPanResponderMove: (_event, { dx, dy }) => {
        // Up gives a little; down it comes along.
        if (!around.still && !over) drag.setValue({ x: dx * 0.6, y: dy > 0 ? dy : dy * 0.2 });
      },
      onPanResponderRelease: (_event, { dy, vy }) =>
        dy > PULL || (dy > 24 && vy > FLICK) ? around.close() : back(),
      onPanResponderTerminate: back,
    }).panHandlers,
  };
}

function ZoomView({
  name,
  primary,
  secondary,
  from,
  viewBox,
  measure,
  onAway,
  onClose,
}: {
  name: string;
  primary: readonly string[];
  secondary: readonly string[];
  /** Where the small figure is, and what it shows. */
  from: MuscleMapBox;
  viewBox: string;
  measure: Measure;
  /** While this has the figure, the small one is not there. */
  onAway: (away: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("MuscleZoom");
  const still = useReducedMotion();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const beside = useBeside();
  const short = window.height < SHORT;

  const [moves] = useState(createMoves);
  const [pull] = useState(() => createPull(moves));
  const { open, fade, alone, drag, shine } = moves;
  const stage = useRef<ComponentRef<typeof View>>(null);
  const [room, setRoom] = useState<MuscleMapBox | null>(null);
  const [target, setTarget] = useState(from);
  const [settled, setSettled] = useState(false);
  const [view, setView] = useState<Side>("both");
  const closing = useRef(false);
  const bar = useScrollbar();

  const show = (next: Side, ms: number) => {
    setView(next);
    Animated.parallel(
      SIDES.map((side) => to(alone[side], side === next ? 1 : 0, still ? 0 : ms)),
    ).start();
  };
  // A tablet, or a phone that was turned, has no switch to come back from one side with.
  if (beside && view !== "both") setView("both");
  useEffect(() => {
    if (beside) for (const side of SIDES) alone[side].setValue(0);
  }, [beside, alone]);

  const onReady = useEffectEvent(() => {
    onAway(true);
    if (still) {
      open.setValue(1);
      to(fade, 1, FADE_MS).start(() => setSettled(true));
      return;
    }
    fade.setValue(1);
    // The fibres take a while to draw, so they wait until nothing moves.
    to(open, 1, OPEN_MS).start(({ finished }) => finished && setSettled(true));
    Animated.sequence([
      Animated.delay(OPEN_MS * 0.6),
      Animated.timing(shine, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.timing(shine, { toValue: 0, duration: 340, useNativeDriver: true }),
    ]).start();
  });
  // Once there is a place to go to.
  const ready = room !== null;
  useEffect(() => {
    if (ready) onReady();
  }, [ready]);
  // Left while open, such as by a sign-out.
  useEffect(() => () => onAway(false), [onAway]);

  const onStage = () =>
    stage.current?.measureInWindow((x, y, width, height) => setRoom({ x, y, width, height }));
  const gone = () => {
    onAway(false);
    // The small one is drawn again before this goes, so there is no gap between them.
    requestAnimationFrame(onClose);
  };
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    pull.stop();
    if (still) return to(fade, 0, FADE_MS).start(gone);
    // Both places may have changed, such as when the phone was turned.
    onStage();
    measure((box) => {
      if (box.width > 0 && box.height > 0) setTarget(box);
      requestAnimationFrame(() =>
        Animated.parallel([
          to(open, 0, CLOSE_MS),
          to(alone.front, 0, CLOSE_MS),
          to(alone.back, 0, CLOSE_MS),
          Animated.timing(drag, {
            toValue: { x: 0, y: 0 },
            duration: CLOSE_MS,
            easing: EASE,
            useNativeDriver: true,
          }),
        ]).start(gone),
      );
    });
  };
  useEffect(() => pull.update({ close, still }));

  /** Fades with a pull this far down. */
  const until = (distance: number, least = 0) =>
    drag.y.interpolate({
      inputRange: [0, distance],
      outputRange: [1, least],
      extrapolate: "clamp",
    });
  const words = Animated.multiply(
    open.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] }),
    until(60),
  );
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={close}
    >
      <Animated.View style={[fill, { opacity: fade }]}>
        <Animated.View
          pointerEvents="none"
          style={[fill, { opacity: Animated.multiply(open, until(480, 0.1)) }]}
        >
          <View className="flex-1 bg-background md:bg-black/60" />
        </Animated.View>
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={close}
          className="absolute inset-0"
        />
        <View pointerEvents="box-none" className="flex-1 items-center justify-center">
          <View
            {...pull.pan}
            onTouchStartCapture={pull.onTouch}
            accessibilityViewIsModal
            onAccessibilityEscape={close}
            className="size-full gap-4 p-4 md:h-[92%] md:max-h-[800px] md:w-[92%] md:max-w-[704px] md:p-6"
            style={
              !beside && {
                paddingTop: insets.top + 16,
                paddingBottom: insets.bottom + 16,
                paddingLeft: insets.left + 16,
                paddingRight: insets.right + 16,
              }
            }
          >
            {beside && (
              <Animated.View
                pointerEvents="none"
                style={[fill, { opacity: Animated.multiply(open, until(260)) }]}
              >
                <View className="flex-1 rounded-3xl border border-border bg-surface" />
              </Animated.View>
            )}
            <Animated.View style={{ opacity: words }}>
              <Text
                accessibilityRole="header"
                className="text-center text-xl font-bold text-foreground md:pr-14 md:text-left md:text-2xl"
              >
                {name}
              </Text>
            </Animated.View>
            {/* Over the words, so the figure is in front of them on its way. */}
            <View
              className={`z-10 flex-1 gap-4 ${short ? "flex-row" : ""}`}
              pointerEvents="box-none"
            >
              <View
                ref={stage}
                collapsable={false}
                accessible
                accessibilityLabel={t("description")}
                onLayout={onStage}
                className="z-10 flex-1"
                // Large text leaves the figure some room; the names scroll.
                style={!short && { minHeight: 160 }}
              >
                {room && (
                  <Bodies
                    moves={moves}
                    room={room}
                    target={target}
                    viewBox={viewBox}
                    primary={primary}
                    secondary={secondary}
                    canBeAlone={!beside}
                    settled={settled}
                    words={words}
                  />
                )}
              </View>
              <Animated.View
                style={{ opacity: words, width: short ? 288 : undefined }}
                className="shrink gap-4"
              >
                <MuscleListScroll
                  bar={bar}
                  names={pull.names}
                  maxHeight={window.height * (short ? 0.5 : 0.28)}
                  color={beside ? "surface" : "background"}
                >
                  <MuscleLists center={!short} primary={primary} secondary={secondary} />
                </MuscleListScroll>
                {!beside && (
                  <View className="flex-row items-center gap-3">
                    <View className="flex-1">
                      <Segments
                        label={t("side")}
                        options={VIEWS.map((value) => ({ value, label: t(value) }))}
                        value={view}
                        onChange={(next) => show(next, OPEN_MS)}
                      />
                    </View>
                    <IconButton icon={X} variant="outline" label={t("close")} onPress={close} />
                  </View>
                )}
              </Animated.View>
            </View>
            {beside && (
              <Animated.View style={{ position: "absolute", top: 16, right: 16, opacity: words }}>
                <IconButton icon={X} variant="outline" label={t("close")} onPress={close} />
              </Animated.View>
            )}
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

/** Both bodies, each on its way between the small figure, its place here, and alone. */
function Bodies({
  moves: { open, alone, drag, shine },
  room,
  target,
  viewBox,
  primary,
  secondary,
  canBeAlone,
  settled,
  words,
}: {
  moves: ReturnType<typeof createMoves>;
  room: MuscleMapBox;
  target: MuscleMapBox;
  viewBox: string;
  primary: readonly string[];
  secondary: readonly string[];
  canBeAlone: boolean;
  settled: boolean;
  words: ReturnType<typeof Animated.multiply>;
}) {
  const t = useTranslations("MuscleZoom");
  const { width, height } = MUSCLE_MAP_SIDE;
  const tall = Math.max(1, room.height - LABELS);
  const pairUnit = Math.min(room.width / (width * 2), tall / height);
  const aloneUnit = canBeAlone ? Math.min(room.width / width, tall / height) : pairUnit;
  // Drawn at its largest and made smaller from there, so it is sharp at every size.
  const box = { width: width * aloneUnit, height: height * aloneUnit };
  const middle = { x: room.width / 2, y: tall / 2 };
  const shrink = drag.y.interpolate({
    inputRange: [0, 900],
    outputRange: [1, 0.4],
    extrapolate: "clamp",
  });
  return (
    <Animated.View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        fill,
        { transform: [{ translateX: drag.x }, { translateY: drag.y }, { scale: shrink }] },
      ]}
    >
      {SIDES.map((side) => {
        const other = side === "front" ? "back" : "front";
        const x = middle.x + ((side === "front" ? -1 : 1) * width * pairUnit) / 2;
        const small = muscleMapSideBox(side, target, viewBox);
        return (
          <Animated.View
            key={side}
            style={{
              ...box,
              position: "absolute",
              left: x - box.width / 2,
              top: middle.y - box.height / 2,
              opacity: not(alone[other]),
              transform: [
                { translateX: between(open, small.x + small.width / 2 - room.x - x, 0) },
                { translateY: between(open, small.y + small.height / 2 - room.y - middle.y, 0) },
                { scale: between(open, small.width / (width * pairUnit), 1) },
              ],
            }}
          >
            <Animated.View
              style={[
                box,
                {
                  transform: [
                    { translateX: between(alone[side], 0, middle.x - x) },
                    { scale: between(alone[side], pairUnit / aloneUnit, 1) },
                  ],
                },
              ]}
            >
              <MuscleFigure side={side} primary={primary} secondary={secondary} />
              {settled && <Fibres side={side} primary={primary} secondary={secondary} />}
              <Shine side={side} primary={primary} opacity={shine} />
            </Animated.View>
          </Animated.View>
        );
      })}
      <Animated.View
        style={{
          position: "absolute",
          left: middle.x - width * pairUnit,
          width: width * pairUnit * 2,
          top: middle.y + (height * pairUnit) / 2 + 6,
          flexDirection: "row",
          opacity: Animated.multiply(words, Animated.multiply(not(alone.front), not(alone.back))),
        }}
      >
        {SIDES.map((side) => (
          <Text
            key={side}
            className="flex-1 text-center text-sm font-semibold text-muted-foreground"
          >
            {t(side)}
          </Text>
        ))}
      </Animated.View>
    </Animated.View>
  );
}

/** The same body again with its fibres, face, hands and feet, coming in over the plain one. */
function Fibres({
  side,
  primary,
  secondary,
}: {
  side: MuscleMapSide;
  primary: readonly string[];
  secondary: readonly string[];
}) {
  const still = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => to(opacity, 1, FADE_MS).start(), [opacity]);
  return (
    <Animated.View style={[fill, { opacity }]}>
      <MuscleFigure large side={side} primary={primary} secondary={secondary} />
    </Animated.View>
  );
}

/** Light over the worked muscles. */
function Shine({
  side,
  primary,
  opacity,
}: {
  side: MuscleMapSide;
  primary: readonly string[];
  opacity: Animated.Value;
}) {
  const key = primary.join();
  const worked = useMemo(
    () => muscleMapPaths(key.split(",").filter(isMuscle), [], [side]).primary,
    [key, side],
  );
  if (worked === "") return null;
  return (
    <Animated.View style={[fill, { opacity: between(opacity, 0, 0.45) }]}>
      <Svg width="100%" height="100%" viewBox={MUSCLE_MAP_SIDE_VIEWBOX[side]}>
        <Path d={worked} fill="#fff" />
      </Svg>
    </Animated.View>
  );
}

/** The main muscles, then the ones it also works. */
export function MuscleLists({
  primary,
  secondary,
  center = false,
}: {
  primary: readonly string[];
  secondary: readonly string[];
  center?: boolean;
}) {
  const t = useTranslations("MuscleZoom");
  const also = secondary.filter((muscle) => !primary.includes(muscle));
  return (
    <>
      <MuscleList
        center={center}
        label={t(also.length > 0 ? "main" : "targets")}
        muscles={primary}
      />
      <MuscleList secondary center={center} label={t("also")} muscles={also} />
    </>
  );
}

function MuscleList({
  label,
  muscles,
  secondary = false,
  center,
}: {
  label: string;
  muscles: readonly string[];
  secondary?: boolean;
  center: boolean;
}) {
  const tMuscle = useTranslations("Muscles");
  if (muscles.length === 0) return null;
  const names = muscles.map((muscle) => (isMuscle(muscle) ? tMuscle(muscle) : muscle));
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${names.join(", ")}`}
      className={`flex-row flex-wrap items-center gap-1.5 ${center ? "justify-center" : ""}`}
    >
      <Text className="mr-1 text-sm font-semibold text-muted-foreground">{label}</Text>
      {names.map((name) => (
        <MuscleTag key={name} name={name} secondary={secondary} />
      ))}
    </View>
  );
}

function MuscleListScroll({
  bar,
  names,
  maxHeight,
  color,
  children,
}: {
  bar: ReturnType<typeof useScrollbar>;
  names: ReturnType<typeof createPull>["names"];
  maxHeight: number;
  color: Color;
  children: ReactNode;
}) {
  const shadow = useScrollShadow();
  return (
    <ScrollShadow shadow={shadow} size={24} color={color} className="grow-0">
      <ScrollView
        {...bar}
        {...names}
        {...shadow.merge(names)}
        alwaysBounceVertical={false}
        className="grow-0"
        style={{ maxHeight }}
        contentContainerClassName="gap-2.5"
      >
        {children}
      </ScrollView>
    </ScrollShadow>
  );
}
