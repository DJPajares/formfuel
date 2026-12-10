"use client";

import { isMuscle, muscleMapDefs, muscleMapFigures } from "@formfuel/shared";
import { Maximize2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * The compact layout cropped close to the two figures (hand tip to hand tip, head to soles), so
 * they draw as large as the screen allows. Front midline x 130, back x 270.
 */
const VIEWBOX = { x: 55, y: 0, width: 290, height: 268 };
const FRONT_X = `${((130 - VIEWBOX.x) / VIEWBOX.width) * 100}%`;
const BACK_X = `${((270 - VIEWBOX.x) / VIEWBOX.width) * 100}%`;
/** How far a finger drags the phone view down before letting go closes it. */
const SWIPE_CLOSE_PX = 96;

/**
 * Makes a muscle illustration tappable: one tap opens it large (full screen on phones, a centered
 * dialog on tablet and desktop) with the front and back labelled and the muscles named. `children`
 * is the small figure; it fills the button, so size the button with `className`.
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
  if (!primary.some(isMuscle) && !secondary.some(isMuscle)) {
    // Nothing to enlarge; keep the caller's size on the figure.
    return <span className={cn("relative inline-flex shrink-0", className)}>{children}</span>;
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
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
      <MuscleZoomView
        name={name}
        primary={primary}
        secondary={secondary}
        onClose={() => setOpen(false)}
      />
    </Dialog>
  );
}

function MuscleZoomView({
  name,
  primary,
  secondary,
  onClose,
}: {
  name: string;
  primary: readonly string[];
  secondary: readonly string[];
  onClose: () => void;
}) {
  const t = useTranslations("MuscleZoom");
  const tMuscles = useTranslations("Muscles");
  const main = primary.filter(isMuscle);
  const also = secondary.filter(isMuscle).filter((m) => !main.includes(m));

  // Swipe down to close on phones, where the view fills the screen like a sheet.
  const popupRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const setOffset = (dy: number) => {
    if (popupRef.current) popupRef.current.style.translate = dy > 0 ? `0 ${dy}px` : "";
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== "touch" || !window.matchMedia("(max-width: 767px)").matches) return;
    const target = event.target as HTMLElement;
    // Drag from the title or the figure; the rest scrolls when it does not fit.
    if (target.closest("button") || !target.closest("[data-zoom-drag]")) return;
    drag.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current) return;
    setOffset(event.clientY - drag.current.y);
  };
  const onPointerEnd = (event: PointerEvent) => {
    if (!drag.current) return;
    const dy = event.clientY - drag.current.y;
    const dx = Math.abs(event.clientX - drag.current.x);
    drag.current = null;
    setOffset(0);
    if (event.type === "pointerup" && dy > SWIPE_CLOSE_PX && dy > dx) onClose();
  };

  return (
    <DialogContent
      ref={popupRef}
      closeLabel={t("close")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      className={cn(
        // Phone: full screen, like a sheet. Tablet and desktop: a large centered dialog.
        "inset-0 flex h-dvh max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto gap-4 rounded-none p-4 pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] sm:max-w-none",
        "md:inset-auto md:top-1/2 md:left-1/2 md:h-auto md:max-h-[92dvh] md:w-full md:overflow-y-auto md:max-w-[min(48rem,calc(100%-3rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-3xl md:p-6",
      )}
    >
      <DialogHeader data-zoom-drag="" className="touch-none pr-12">
        <DialogTitle className="text-xl font-bold tracking-tight md:text-2xl">{name}</DialogTitle>
        <DialogDescription className="text-base md:text-sm">{t("description")}</DialogDescription>
      </DialogHeader>

      <figure className="flex min-h-0 flex-1 flex-col justify-center gap-4">
        <div
          data-zoom-drag=""
          className="mx-auto flex w-full max-w-[max(12rem,calc((100dvh-24rem)*290/268))] min-w-0 shrink-0 touch-none flex-col gap-1.5 md:max-w-[max(14rem,calc((92dvh-19rem)*290/268))]"
        >
          <ZoomFigure primary={primary} secondary={secondary} />
          <div aria-hidden="true" className="relative h-5">
            {[
              [FRONT_X, t("front")],
              [BACK_X, t("back")],
            ].map(([left, label]) => (
              <span
                key={label}
                className="text-muted-foreground absolute top-0 -translate-x-1/2 text-sm font-semibold tracking-wider uppercase"
                style={{ left }}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
        <figcaption className="flex shrink-0 flex-col gap-2.5">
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
        </figcaption>
      </figure>

      <Button
        type="button"
        variant="outline"
        className="h-12 text-base md:hidden"
        onClick={onClose}
      >
        {t("close")}
      </Button>
    </DialogContent>
  );
}

/** The large textured figure; rendered only while the view is open. */
function ZoomFigure({
  primary,
  secondary,
}: {
  primary: readonly string[];
  secondary: readonly string[];
}) {
  const id = useId();
  const primaryKey = primary.join(",");
  const secondaryKey = secondary.join(",");
  const html = useMemo(() => {
    const options = { id, texture: true };
    const [front, back] = muscleMapFigures(
      primaryKey.split(",").filter(isMuscle),
      secondaryKey.split(",").filter(isMuscle),
      "compact",
      options,
    );
    return muscleMapDefs(options) + front + back;
  }, [id, primaryKey, secondaryKey]);
  return (
    <svg
      viewBox={`${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.width} ${VIEWBOX.height}`}
      aria-hidden="true"
      focusable="false"
      className="muscle-map bg-background aspect-[290/268] w-full rounded-2xl border"
      // Static shapes from packages/shared, never user input.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function MuscleGroup({ label, dot, names }: { label: string; dot: string; names: string[] }) {
  if (names.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-muted-foreground mr-1 inline-flex items-center gap-1.5 text-sm font-semibold">
        <span className={cn("size-2.5 rounded-full", dot)} aria-hidden="true" />
        {label}
      </span>
      <ul className="contents">
        {names.map((n) => (
          <li
            key={n}
            className="bg-background text-foreground rounded-full border px-2.5 py-0.5 text-base font-medium md:text-sm"
          >
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}
