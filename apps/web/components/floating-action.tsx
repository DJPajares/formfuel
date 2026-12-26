"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The look of a page's main action when it floats over the page, in the thumb's reach. */
export const FLOATING_ACTION =
  "h-14 gap-2 rounded-full pr-6 pl-5 text-lg font-semibold shadow-lg shadow-black/20";

/** Of the anchor's height: less than this in view counts as gone. */
const IN_VIEW = 0.5;

/**
 * The page's main action again, over the phone's bottom bar, while the page's own button is out of
 * view. It names what it does, and only the current tab stands out in the bar itself. `children` is
 * one button or link with the FLOATING_ACTION look.
 */
export function FloatingAction({
  anchor,
  hold = false,
  children,
}: {
  /** The page's own button. Without it there is nothing to repeat. */
  anchor: Element | null;
  /** Stays while something it opened is still attached to it. */
  hold?: boolean;
  children: ReactNode;
}) {
  // Told about one anchor only: a new one starts hidden, until it is known to be out of view.
  const [gone, setGone] = useState<Element | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!anchor) return;
    const phone = matchMedia("(width < 48rem)");
    let observer: IntersectionObserver | undefined;
    const watch = () => {
      observer?.disconnect();
      if (!phone.matches || !box.current) return;
      // The bottom bar reaches almost up to the floating button. Under the bar is out of view too.
      const covered = (Number.parseFloat(getComputedStyle(box.current).bottom) || 0) - 16;
      observer = new IntersectionObserver(
        (entries) => {
          const last = entries.at(-1);
          setGone(last && last.intersectionRatio < IN_VIEW ? anchor : null);
        },
        { rootMargin: `0px 0px ${-Math.max(0, covered)}px 0px`, threshold: IN_VIEW },
      );
      observer.observe(anchor);
    };
    watch();
    // A phone that is turned gains or loses its bottom bar.
    phone.addEventListener("change", watch);
    return () => {
      phone.removeEventListener("change", watch);
      observer?.disconnect();
      // The page may be hidden and come back at its top.
      setGone(null);
    };
  }, [anchor]);

  if (!anchor) return null;
  const shown = hold || gone === anchor;
  return (
    <div
      ref={box}
      data-floating-action
      data-page-sticky-bottom={shown ? "phone" : undefined}
      inert={!shown}
      className={cn(
        "ease-nav fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(var(--shell-bottom)+1.75rem)] z-10 origin-bottom-right transition-[opacity,translate,scale] duration-300 md:hidden",
        !shown && "translate-y-10 scale-75 opacity-0",
      )}
    >
      {children}
    </div>
  );
}
