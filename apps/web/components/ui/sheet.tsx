"use client";

import * as React from "react";
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { ScrollShadow } from "@/components/ui/scroll-shadow";
import { XIcon } from "lucide-react";

const SheetActionsContext =
  React.createContext<React.RefObject<SheetPrimitive.Root.Actions | null> | null>(null);

const INTERACTIVE_DRAG_IGNORE =
  'input, textarea, select, [contenteditable="true"], [role="slider"]';

function hasScrolledAncestor(target: EventTarget | null, root: HTMLElement): boolean {
  let node = target instanceof Element ? target : null;
  while (node && node !== root) {
    if (node.scrollHeight > node.clientHeight + 1 && node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return root.scrollHeight > root.clientHeight + 1 && root.scrollTop > 0;
}

function Sheet({ actionsRef, ...props }: SheetPrimitive.Root.Props) {
  const internalActionsRef = React.useRef<SheetPrimitive.Root.Actions | null>(null);
  const resolvedActionsRef = actionsRef ?? internalActionsRef;
  return (
    <SheetActionsContext value={resolvedActionsRef}>
      <SheetPrimitive.Root data-slot="sheet" actionsRef={resolvedActionsRef} {...props} />
    </SheetActionsContext>
  );
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetPortal({ ...props }: SheetPrimitive.Portal.Props) {
  return <SheetPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetOverlay({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/60 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-xs",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Enables pull-down-to-dismiss on bottom sheets (both touch anywhere when scrolled to top and
 * mouse drag on the grab handle), while staying inactive on tablet/desktop modals or right drawers.
 */
function useBottomSheetPullToDismiss(
  popup: HTMLDivElement | null,
  enabled: boolean,
  desktop: "modal" | "right" | "bottom",
  onDismiss: () => void,
) {
  const dismissRef = React.useRef(onDismiss);
  React.useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  React.useEffect(() => {
    if (!enabled || !popup) return;

    const isBottomLayout = () =>
      desktop === "bottom" || window.matchMedia("(max-width: 767.98px)").matches;
    const prefersReducedMotion = () =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    type DragState = {
      startX: number;
      startY: number;
      lastY: number;
      lastTime: number;
      velocityY: number;
      offset: number;
      dragging: boolean;
      fromHandle: boolean;
      target: EventTarget | null;
      pointerId?: number;
    };

    let drag: DragState | null = null;
    let settleTimer: number | null = null;

    const clearSettleTimer = () => {
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const resetStyles = () => {
      clearSettleTimer();
      popup.style.transition = "";
      popup.style.transform = "";
    };

    const startDrag = (
      clientX: number,
      clientY: number,
      target: EventTarget | null,
      pointerId?: number,
    ) => {
      if (!isBottomLayout()) return;
      const el = target instanceof Element ? target : null;
      const fromHandle = Boolean(el?.closest('[data-slot="sheet-handle"]'));
      if (!fromHandle) {
        if (el?.closest(INTERACTIVE_DRAG_IGNORE)) return;
        if (hasScrolledAncestor(target, popup)) return;
      }
      clearSettleTimer();
      const now = performance.now();
      drag = {
        startX: clientX,
        startY: clientY,
        lastY: clientY,
        lastTime: now,
        velocityY: 0,
        offset: 0,
        dragging: false,
        fromHandle,
        target,
        pointerId,
      };
    };

    const moveDrag = (clientX: number, clientY: number, preventDefault: () => void) => {
      if (!drag) return;
      const dx = clientX - drag.startX;
      const dy = clientY - drag.startY;

      if (!drag.dragging) {
        if (!drag.fromHandle && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          drag = null;
          return;
        }
        if (dy < -6) {
          drag = null;
          return;
        }
        if (dy > 8 && (drag.fromHandle || dy > Math.abs(dx))) {
          if (!drag.fromHandle && hasScrolledAncestor(drag.target, popup)) {
            drag = null;
            return;
          }
          drag.dragging = true;
          popup.style.transition = "none";
        } else {
          return;
        }
      }

      preventDefault();
      const now = performance.now();
      const dt = Math.max(1, now - drag.lastTime);
      drag.velocityY = (clientY - drag.lastY) / dt;
      drag.lastY = clientY;
      drag.lastTime = now;
      drag.offset = Math.max(0, dy);
      popup.style.transform = `translateY(${drag.offset}px)`;
    };

    const finishDrag = (cancelled: boolean) => {
      const current = drag;
      drag = null;
      if (!current || !current.dragging) return;

      const height = popup.getBoundingClientRect().height || 400;
      const threshold = Math.min(120, height * 0.3);
      const shouldDismiss =
        !cancelled &&
        (current.offset >= threshold || (current.offset >= 40 && current.velocityY > 0.5));

      if (prefersReducedMotion()) {
        resetStyles();
        if (shouldDismiss) dismissRef.current();
        return;
      }

      if (shouldDismiss) {
        let done = false;
        const complete = () => {
          if (done) return;
          done = true;
          popup.removeEventListener("transitionend", onEnd);
          clearSettleTimer();
          dismissRef.current();
        };
        const onEnd = (e: TransitionEvent) => {
          if (e.target === popup && e.propertyName === "transform") complete();
        };
        popup.addEventListener("transitionend", onEnd);
        popup.style.transition = "transform 160ms ease-out";
        popup.style.transform = "translateY(100%)";
        settleTimer = window.setTimeout(complete, 190);
      } else {
        let done = false;
        const complete = () => {
          if (done) return;
          done = true;
          popup.removeEventListener("transitionend", onEnd);
          resetStyles();
        };
        const onEnd = (e: TransitionEvent) => {
          if (e.target === popup && e.propertyName === "transform") complete();
        };
        popup.addEventListener("transitionend", onEnd);
        popup.style.transition = "transform 200ms cubic-bezier(0.2, 0, 0, 1)";
        popup.style.transform = "translateY(0px)";
        settleTimer = window.setTimeout(complete, 230);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      const touch = e.touches[0]!;
      startDrag(touch.clientX, touch.clientY, e.target);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!drag || e.touches.length !== 1) return;
      const touch = e.touches[0]!;
      moveDrag(touch.clientX, touch.clientY, () => {
        if (e.cancelable) e.preventDefault();
      });
    };
    const onTouchEnd = () => finishDrag(false);
    const onTouchCancel = () => finishDrag(true);

    // Mouse/pen drag support when grabbing the handle directly.
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      const el = e.target instanceof Element ? e.target : null;
      if (!el?.closest('[data-slot="sheet-handle"]')) return;
      startDrag(e.clientX, e.clientY, e.target, e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      moveDrag(e.clientX, e.clientY, () => e.preventDefault());
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      finishDrag(false);
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (!drag || drag.pointerId !== e.pointerId) return;
      finishDrag(true);
    };

    popup.addEventListener("touchstart", onTouchStart, { passive: true });
    popup.addEventListener("touchmove", onTouchMove, { passive: false });
    popup.addEventListener("touchend", onTouchEnd, { passive: true });
    popup.addEventListener("touchcancel", onTouchCancel, { passive: true });
    popup.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);

    return () => {
      resetStyles();
      popup.removeEventListener("touchstart", onTouchStart);
      popup.removeEventListener("touchmove", onTouchMove);
      popup.removeEventListener("touchend", onTouchEnd);
      popup.removeEventListener("touchcancel", onTouchCancel);
      popup.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [popup, enabled, desktop]);
}

function SheetContent({
  ref,
  className,
  children,
  side = "right",
  desktop = "modal",
  closeLabel,
  closeClassName,
  scrollable = false,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: "top" | "right" | "bottom" | "left";
  /** Presentation from `md` up when `side="bottom"`: centered modal (default), right drawer, or bottom sheet. */
  desktop?: "modal" | "right" | "bottom";
  /** Accessible name of the built-in close button; omit to render no close button. */
  closeLabel?: string;
  /** Extra classes for the close button, for example a 48 px target in live mode. */
  closeClassName?: string;
  /**
   * Scroll the content inside the sheet, with edge fades (ScrollShadow), instead of scrolling the
   * whole panel. The close button stays put. Pair it with a `max-h-*` on the sheet.
   */
  scrollable?: boolean;
}) {
  const sheetActions = React.use(SheetActionsContext);
  const [popupNode, setPopupNode] = React.useState<HTMLDivElement | null>(null);

  const setPopupRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      setPopupNode(node);
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  useBottomSheetPullToDismiss(popupNode, side === "bottom", desktop, () => {
    sheetActions?.current?.close();
  });

  return (
    <SheetPortal>
      <SheetOverlay />
      <SheetPrimitive.Popup
        ref={setPopupRef}
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          "fixed z-50 flex flex-col gap-4 bg-popover bg-clip-padding text-sm text-popover-foreground shadow-lg transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0",
          side === "bottom" && [
            "inset-x-0 bottom-0 h-auto overscroll-y-contain border-t",
            desktop === "bottom"
              ? "data-ending-style:translate-y-[2.5rem] data-starting-style:translate-y-[2.5rem]"
              : "max-md:data-ending-style:translate-y-[2.5rem] max-md:data-starting-style:translate-y-[2.5rem]",
            desktop === "modal" &&
              "md:inset-x-auto md:top-1/2 md:bottom-auto md:left-1/2 md:w-[calc(100%-2rem)] md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border md:data-ending-style:scale-95 md:data-starting-style:scale-95",
            desktop === "right" &&
              "md:inset-x-auto md:inset-y-0 md:right-0 md:left-auto md:h-full md:max-h-none md:w-full md:max-w-md md:rounded-none md:border-t-0 md:border-l md:data-ending-style:translate-x-[2.5rem] md:data-starting-style:translate-x-[2.5rem]",
          ],
          side === "left" &&
            "inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm data-ending-style:translate-x-[-2.5rem] data-starting-style:translate-x-[-2.5rem]",
          side === "right" &&
            "inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm data-ending-style:translate-x-[2.5rem] data-starting-style:translate-x-[2.5rem]",
          side === "top" &&
            "inset-x-0 top-0 h-auto border-b data-ending-style:translate-y-[-2.5rem] data-starting-style:translate-y-[-2.5rem]",
          className,
        )}
        {...props}
      >
        {side === "bottom" && (
          <div
            data-slot="sheet-handle"
            aria-hidden="true"
            className={cn(
              "flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-0.5 active:cursor-grabbing",
              desktop !== "bottom" && "md:hidden",
            )}
          >
            <span className="bg-muted-foreground/35 h-1.5 w-10 rounded-full" />
          </div>
        )}
        {closeLabel && (
          <SheetPrimitive.Close
            data-slot="sheet-close"
            render={
              <Button
                variant="ghost"
                className={cn(
                  "absolute top-3 right-3 z-10 size-11 lg:size-9",
                  // Content scrolls under the fixed button, so give it a surface.
                  scrollable && "bg-popover/80 backdrop-blur-sm",
                  closeClassName,
                )}
                size="icon"
              />
            }
          >
            <XIcon />
            <span className="sr-only">{closeLabel}</span>
          </SheetPrimitive.Close>
        )}
        {scrollable ? (
          // pb-2 / -mb-2 keep the last control's focus ring inside the scroller instead of clipped.
          <ScrollShadow className="-mb-2 flex min-h-0 flex-col gap-[inherit] pb-2">
            {children}
          </ScrollShadow>
        ) : (
          children
        )}
      </SheetPrimitive.Popup>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex flex-col gap-0.5 p-4", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("mt-auto flex flex-col gap-2 p-4", className)}
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn("font-heading text-base font-medium text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
};
