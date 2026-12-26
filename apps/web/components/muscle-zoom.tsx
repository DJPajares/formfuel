"use client";

import {
  isMuscle,
  MUSCLE_MAP_COMPACT_VIEWBOX,
  MUSCLE_MAP_SIDE,
  MUSCLE_MAP_SIDE_VIEWBOX,
  type MuscleMapBox,
  muscleMapDefs,
  muscleMapFigures,
  muscleMapPaths,
  muscleMapSideBox,
  type MuscleMapSide,
} from "@formfuel/shared";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Maximize2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

const SIDES = ["front", "back"] as const;
const VIEWS = ["both", ...SIDES] as const;
type View = (typeof VIEWS)[number];

/** Short enough to never wait for: the figure can be read while it still grows. */
const OPEN_MS = 260;
const CLOSE_MS = 220;
const FADE_MS = 140;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** Letting go closes after a drag this far down, or a shorter one this fast (px per ms). */
const SWIPE_CLOSE_PX = 96;
const FLICK_PX = 24;
const FLICK_SPEED = 0.5;

const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Moves or fades an element to `to`, from wherever it is now, even halfway through a move. */
function move(
  element: HTMLElement | null,
  ms: number,
  to: { transform?: string; opacity?: string },
  delay = 0,
) {
  if (!element) return;
  element.style.transition =
    ms === 0
      ? "none"
      : Object.keys(to)
          .map((property) => `${property} ${ms}ms ${EASE} ${delay}ms`)
          .join(", ");
  Object.assign(element.style, to);
}

/** Where the drawing in an SVG starts: inside its border and padding. */
function drawnBox(svg: SVGElement): MuscleMapBox {
  const { x, y, width, height } = svg.getBoundingClientRect();
  const style = getComputedStyle(svg);
  const edge = (side: "Left" | "Right" | "Top" | "Bottom") =>
    Number.parseFloat(style[`border${side}Width`]) + Number.parseFloat(style[`padding${side}`]);
  return {
    x: x + edge("Left"),
    y: y + edge("Top"),
    width: width - edge("Left") - edge("Right"),
    height: height - edge("Top") - edge("Bottom"),
  };
}

/**
 * Makes a muscle illustration tappable: the figure grows out of its place into a large view (full
 * screen on phones, a centered window on tablet and desktop) with the front and back labelled and
 * the muscles named, and shrinks back when it closes. `children` is the small figure; it fills the
 * button, so size the button with `className`.
 * Never put this inside another button or link: rows that already open a guide keep their thumb.
 */
export function MuscleZoom({
  name,
  primary,
  secondary = [],
  children,
  className,
  badge = "md",
}: {
  /** What the muscles belong to: an exercise or a workout. Titles the enlarged view. */
  name: string;
  primary: readonly string[];
  secondary?: readonly string[];
  children: ReactNode;
  className?: string;
  /** The corner hint that says "this enlarges". `sm` for thumbs under about 80 px wide. */
  badge?: "sm" | "md";
}) {
  const t = useTranslations("MuscleZoom");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = useRef<DialogPrimitive.Root.Actions>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  if (!primary.some(isMuscle) && !secondary.some(isMuscle)) {
    // Nothing to enlarge; keep the caller's size on the figure.
    return <span className={cn("relative inline-flex shrink-0", className)}>{children}</span>;
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next, details) => {
        // The view stays until it asks to go, once the figure is back in its place.
        if (!next) details.preventUnmountOnClose();
        setOpen(next);
      }}
      actionsRef={actions}
    >
      <DialogTrigger
        ref={trigger}
        aria-label={t("openFor", { name })}
        render={
          <Button
            type="button"
            variant="ghost"
            className={cn(
              "group/zoom relative h-auto rounded-xl p-0 whitespace-normal hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent",
              className,
            )}
          />
        }
      >
        {children}
        <span
          aria-hidden="true"
          className={cn(
            "bg-background/85 text-foreground ring-border absolute grid place-items-center rounded-full shadow-sm ring-1 backdrop-blur-sm transition-transform group-hover/zoom:scale-110 motion-reduce:transition-none",
            badge === "sm" ? "top-0.5 right-0.5 size-5" : "top-2 right-2 size-8",
          )}
        >
          <Maximize2 className={badge === "sm" ? "size-3" : "size-4"} />
        </span>
      </DialogTrigger>
      <DialogPortal>
        <DialogPrimitive.Popup
          initialFocus={closeButton}
          className="text-foreground fixed inset-0 z-50 outline-none"
        >
          <MuscleZoomView
            open={open}
            trigger={trigger}
            closeButton={closeButton}
            name={name}
            primary={primary}
            secondary={secondary}
            onClose={() => actions.current?.close()}
            onGone={() => actions.current?.unmount()}
          />
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

function MuscleZoomView({
  open,
  trigger,
  closeButton,
  name,
  primary,
  secondary,
  onClose,
  onGone,
}: {
  open: boolean;
  /** Holds the small figure this one grows from. */
  trigger: RefObject<HTMLButtonElement | null>;
  closeButton: RefObject<HTMLButtonElement | null>;
  name: string;
  primary: readonly string[];
  secondary: readonly string[];
  onClose: () => void;
  /** The closing move is over. */
  onGone: () => void;
}) {
  const t = useTranslations("MuscleZoom");
  const tMuscles = useTranslations("Muscles");
  const main = primary.filter(isMuscle);
  const also = secondary.filter(isMuscle).filter((m) => !main.includes(m));

  const root = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pair = useRef<HTMLDivElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const bodies = { front, back };

  const [view, setView] = useState<View>("both");
  const shown = useRef<View>("both");
  const small = useRef<SVGElement | null>(null);
  const isIn = useRef(false);
  const fadeOut = useRef<Animation>(null);
  const drag = useRef<{ id: number; x: number; y: number; at: number } | null>(null);

  /** What moves a body from its place beside the other into `box`, in window coordinates. */
  function into(side: MuscleMapSide, box: MuscleMapBox): string {
    const body = bodies[side].current!;
    // Neither the stage nor these offsets change with a move, so this is right halfway through one.
    const rest = stage.current!.getBoundingClientRect();
    const x = box.x - (rest.x + pair.current!.offsetLeft + body.offsetLeft);
    const y = box.y - (rest.y + pair.current!.offsetTop + body.offsetTop);
    return `translate(${x}px, ${y}px) scale(${box.width / body.offsetWidth})`;
  }

  /** Both bodies side by side, or one as large as fits. */
  function show(next: View, ms: number) {
    if (!stage.current) return;
    shown.current = next;
    move(labels.current, ms, { opacity: next === "both" ? "1" : "0" });
    const room = stage.current.getBoundingClientRect();
    const unit = Math.min(room.width / MUSCLE_MAP_SIDE.width, room.height / MUSCLE_MAP_SIDE.height);
    const width = unit * MUSCLE_MAP_SIDE.width;
    const height = unit * MUSCLE_MAP_SIDE.height;
    const large = {
      x: room.x + (room.width - width) / 2,
      y: room.y + (room.height - height) / 2,
      width,
      height,
    };
    for (const side of SIDES) {
      move(bodies[side].current, ms, {
        transform: side === next ? into(side, large) : "none",
        opacity: next === "both" || side === next ? "1" : "0",
      });
    }
  }

  /** Puts both bodies over the small figure. False when it isn't on the screen to go to. */
  function toSmall(ms: number): boolean {
    const svg = trigger.current?.querySelector<SVGElement>("svg.muscle-map");
    const box = svg && drawnBox(svg);
    if (!box || box.width <= 0 || box.height <= 0) return false;
    const viewBox = svg.getAttribute("viewBox") ?? MUSCLE_MAP_COMPACT_VIEWBOX;
    const layout = viewBox === MUSCLE_MAP_COMPACT_VIEWBOX ? "compact" : "wide";
    for (const side of SIDES) {
      move(bodies[side].current, ms, {
        transform: into(side, muscleMapSideBox(side, box, viewBox, layout)),
        opacity: "1",
      });
    }
    if (small.current !== svg) small.current?.removeAttribute("data-away");
    small.current = svg;
    svg.setAttribute("data-away", "");
    return true;
  }

  function backInPlace() {
    isIn.current = false;
    small.current?.removeAttribute("data-away");
    small.current = null;
  }

  /** The words and buttons around the figure. */
  const around = () => root.current?.querySelectorAll<HTMLElement>("[data-around]") ?? [];
  const layers = (ms: number, opacity: "0" | "1", delay = 0) => {
    move(scrim.current, ms, { opacity });
    move(panel.current, ms, { opacity });
    for (const element of around()) move(element, ms * 0.8, { opacity }, delay);
    move(labels.current, ms * 0.8, { opacity: shown.current === "both" ? opacity : "0" }, delay);
  };

  function enter() {
    const reopened = isIn.current;
    isIn.current = true;
    fadeOut.current?.cancel();
    fadeOut.current = null;
    // Closing left them on the way; from here on they are where they were asked to be.
    move(pair.current, reopened && !isStill() ? OPEN_MS : 0, { transform: "none" });
    if (isStill() || (!reopened && !toSmall(0))) {
      show(shown.current, 0);
      layers(0, "1");
      root.current?.animate({ opacity: [0, 1] }, { duration: FADE_MS });
      return;
    }
    if (!reopened) layers(0, "0");
    // The browser has to see where they start.
    void root.current?.offsetWidth;
    show(shown.current, OPEN_MS);
    layers(OPEN_MS * 0.7, "1", OPEN_MS * 0.25);
    for (const glow of root.current?.querySelectorAll("[data-glow]") ?? []) {
      glow.animate(
        { opacity: [0, 0.9, 0] },
        { duration: 520, delay: OPEN_MS * 0.6, easing: "ease-out" },
      );
    }
  }

  /** Starts the way out, and says how long it takes. */
  function leave(): number {
    // A finger that is still down has nothing to pull any more.
    drag.current = null;
    if (isStill() || !toSmall(CLOSE_MS)) {
      fadeOut.current =
        root.current?.animate({ opacity: [1, 0] }, { duration: FADE_MS, fill: "forwards" }) ?? null;
      return FADE_MS;
    }
    move(pair.current, CLOSE_MS, { transform: "none" });
    layers(CLOSE_MS * 0.8, "0");
    return CLOSE_MS;
  }

  const onEnter = useEffectEvent(enter);
  const onLeave = useEffectEvent(leave);
  const onBack = useEffectEvent(backInPlace);
  const onLeft = useEffectEvent(onGone);
  useLayoutEffect(() => {
    if (open) return onEnter();
    const timer = setTimeout(() => {
      onBack();
      onLeft();
    }, onLeave());
    return () => clearTimeout(timer);
  }, [open]);
  // Left while open, such as by the browser's back button.
  useEffect(() => () => onBack(), []);

  // The figure follows the room it has, such as when a tablet is turned.
  const onResize = useEffectEvent(() => {
    // From tablets up both are large, and the switch between them is not there.
    const next = window.matchMedia("(min-width: 768px)").matches ? "both" : shown.current;
    setView(next);
    if (open) show(next, 0);
  });
  useEffect(() => {
    const listener = () => onResize();
    window.addEventListener("resize", listener);
    return () => window.removeEventListener("resize", listener);
  }, []);

  // A finger drags the figure down, and off it goes.
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "touch" || !event.isPrimary || !open) return;
    const target = event.target as HTMLElement;
    if (target.closest("button")) return;
    // The names scroll when there are many.
    const names = target.closest("[data-zoom-names]");
    if (names && names.scrollHeight > names.clientHeight + 1) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      at: event.timeStamp,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId || isStill() || !pair.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    const down = Math.max(0, dy);
    move(pair.current, 0, {
      // Up gives a little; down it comes along, a bit smaller.
      transform: `translate(${dx * 0.6}px, ${dy > 0 ? dy : dy * 0.2}px) scale(${1 - down / 1500})`,
    });
    move(scrim.current, 0, { opacity: String(Math.max(0.1, 1 - down / 480)) });
    move(panel.current, 0, { opacity: String(Math.max(0, 1 - down / 260)) });
    for (const element of around()) {
      move(element, 0, { opacity: String(Math.max(0, 1 - down / 60)) });
    }
  };
  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    const dy = event.clientY - drag.current.y;
    const speed = dy / Math.max(1, event.timeStamp - drag.current.at);
    drag.current = null;
    const flicked = dy > FLICK_PX && speed > FLICK_SPEED;
    if (event.type === "pointerup" && (dy > SWIPE_CLOSE_PX || flicked)) return onClose();
    const ms = isStill() ? 0 : 200;
    move(pair.current, ms, { transform: "none" });
    layers(ms, "1");
  };

  return (
    <div
      ref={root}
      className="absolute inset-0"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <div
        ref={scrim}
        aria-hidden="true"
        className="bg-background absolute inset-0 touch-none md:bg-black/60"
        onClick={onClose}
      />
      {/* Full screen on phones; from tablets up a large window in the middle. */}
      <div className="absolute inset-0 isolate m-auto flex touch-none flex-col gap-[16px] p-[16px] pt-[calc(16px+env(safe-area-inset-top))] pb-[calc(16px+env(safe-area-inset-bottom))] md:h-[min(92dvh,50rem)] md:w-[min(44rem,calc(100%-3rem))] md:p-6">
        <div
          ref={panel}
          aria-hidden="true"
          className="bg-surface ring-foreground/10 absolute inset-0 -z-10 hidden rounded-3xl ring-1 md:block"
        />
        <div data-around="" className="relative md:pr-14">
          <DialogTitle className="text-center text-xl leading-tight font-bold tracking-tight md:text-left md:text-2xl">
            {name}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("description")}</DialogDescription>
        </div>

        <div className="phone-landscape:flex-row flex min-h-0 flex-1 flex-col gap-[16px]">
          <div
            ref={stage}
            className="pointer-events-none relative z-10 flex min-h-[min(180px,40dvh)] min-w-0 flex-1 items-center justify-center pb-7 [container-type:size]"
          >
            <div
              ref={pair}
              className="relative flex aspect-[290/268] w-[min(100cqw,calc(100cqh*290/268))]"
            >
              {SIDES.map((side) => (
                <div
                  key={side}
                  ref={bodies[side]}
                  className="relative h-full w-1/2 origin-top-left"
                >
                  <ZoomBody side={side} primary={primary} secondary={secondary} />
                </div>
              ))}
              <div
                ref={labels}
                aria-hidden="true"
                className="text-muted-foreground absolute inset-x-0 top-full flex pt-1.5 text-center text-sm font-semibold"
              >
                {SIDES.map((side) => (
                  <span key={side} className="flex-1">
                    {t(side)}
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div
            data-around=""
            className="phone-landscape:w-[min(18rem,50%)] phone-landscape:shrink-0 phone-landscape:justify-end flex min-h-0 flex-col gap-[16px]"
          >
            <ScrollShadow
              data-zoom-names=""
              className="phone-landscape:max-h-none flex max-h-[28dvh] min-h-0 touch-none flex-col gap-2.5 data-scroll-end:touch-pan-y data-scroll-start:touch-pan-y md:items-center"
            >
              <MuscleGroup
                label={also.length > 0 ? t("main") : t("targets")}
                dot="bg-muscle-primary"
                names={main.map((m) => tMuscles(m))}
              />
              <MuscleGroup
                label={t("also")}
                dot="bg-muscle-secondary"
                names={also.map((m) => tMuscles(m))}
              />
            </ScrollShadow>
            {/* In reach of a thumb on phones. With large text, Close gets a line of its own. */}
            <div className="flex shrink-0 flex-wrap justify-end gap-[12px]">
              <ToggleGroup
                aria-label={t("side")}
                value={[view]}
                onValueChange={([next]) => {
                  // A tap on the one that is on would leave none.
                  if (!next) return;
                  setView(next as View);
                  show(next as View, isStill() ? 0 : OPEN_MS);
                }}
                className="bg-background grid h-[56px] min-w-[8.5rem] flex-1 grid-cols-3 gap-[4px] rounded-full border p-[4px] md:hidden"
              >
                {VIEWS.map((option) => (
                  <ToggleGroupItem
                    key={option}
                    value={option}
                    className="text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground hover:text-foreground h-full min-w-0 rounded-full px-0 text-base font-semibold"
                  >
                    {t(option)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button
                ref={closeButton}
                type="button"
                variant="outline"
                size="icon"
                aria-label={t("close")}
                className="size-[56px] shrink-0 rounded-full md:absolute md:top-4 md:right-4 md:size-12 lg:size-12"
                onClick={onClose}
              >
                <X className="size-5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One body, large and with muscle fibres, and the light that passes over what is worked. */
function ZoomBody({
  side,
  primary,
  secondary,
}: {
  side: MuscleMapSide;
  primary: readonly string[];
  secondary: readonly string[];
}) {
  const id = useId();
  const primaryKey = primary.join(",");
  const secondaryKey = secondary.join(",");
  const { html, worked } = useMemo(() => {
    const options = { id, texture: true };
    const main = primaryKey.split(",").filter(isMuscle);
    const also = secondaryKey.split(",").filter(isMuscle);
    const figures = muscleMapFigures(main, also, "compact", options);
    return {
      html: muscleMapDefs(options) + figures[SIDES.indexOf(side)],
      worked: muscleMapPaths(main, also, [side]).primary,
    };
  }, [id, side, primaryKey, secondaryKey]);
  return (
    <>
      <svg
        viewBox={MUSCLE_MAP_SIDE_VIEWBOX[side]}
        aria-hidden="true"
        focusable="false"
        className="muscle-map size-full"
        // Static shapes from packages/shared, never user input.
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {worked && (
        <svg
          data-glow=""
          viewBox={MUSCLE_MAP_SIDE_VIEWBOX[side]}
          aria-hidden="true"
          focusable="false"
          className="fill-muscle-primary absolute inset-0 size-full opacity-0 blur-sm brightness-125"
        >
          <path d={worked} />
        </svg>
      )}
    </>
  );
}

function MuscleGroup({ label, dot, names }: { label: string; dot: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="phone-landscape:justify-start flex flex-wrap items-center justify-center gap-1.5">
      <span className="text-muted-foreground mr-1 text-sm font-semibold">{label}</span>
      <ul className="contents">
        {names.map((n) => (
          <li
            key={n}
            className="bg-surface-raised text-foreground inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-base font-medium md:text-sm"
          >
            <span className={cn("size-2 rounded-full", dot)} aria-hidden="true" />
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}
