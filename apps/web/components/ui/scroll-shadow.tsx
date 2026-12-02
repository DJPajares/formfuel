"use client";

import * as React from "react";
import { cn } from "cn";

type ScrollShadowProps = React.ComponentProps<"div"> & {
  /** Scroll axis. Edge fades appear only on the side(s) that still have content to scroll to. */
  orientation?: "vertical" | "horizontal";
  /** Fade length in pixels. */
  size?: number;
  /** Hide the scrollbar (still scrollable by touch, wheel, trackpad and keyboard). Defaults to true for horizontal rows. */
  hideScrollBar?: boolean;
};

/**
 * A scroll container that fades its edges while there is more content to scroll to, in the style
 * of HeroUI's ScrollShadow. The fade is an alpha mask, so it works on any background and theme.
 */
function ScrollShadow({
  orientation = "vertical",
  size = 40,
  hideScrollBar = orientation === "horizontal",
  className,
  style,
  ref,
  children,
  ...props
}: ScrollShadowProps) {
  const localRef = React.useRef<HTMLDivElement | null>(null);

  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      localRef.current = node;
      if (typeof ref === "function") return ref(node);
      if (ref) ref.current = node;
    },
    [ref],
  );

  React.useEffect(() => {
    const el = localRef.current;
    if (!el) return;
    const horizontal = orientation === "horizontal";

    const update = () => {
      // scrollLeft is negative in right-to-left layouts; its magnitude is the distance from the start.
      const position = Math.abs(horizontal ? el.scrollLeft : el.scrollTop);
      const max = horizontal ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
      // 1 px of slack absorbs sub-pixel rounding at either end.
      el.toggleAttribute("data-scroll-start", position > 1);
      el.toggleAttribute("data-scroll-end", max - position > 1);
    };

    const resize = new ResizeObserver(update);
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(el);
      for (const child of el.children) resize.observe(child);
    };
    const mutations = new MutationObserver(() => {
      observeChildren();
      update();
    });

    observeChildren();
    mutations.observe(el, { childList: true });
    el.addEventListener("scroll", update, { passive: true });
    update();

    return () => {
      el.removeEventListener("scroll", update);
      mutations.disconnect();
      resize.disconnect();
    };
  }, [orientation]);

  return (
    <div
      ref={setRef}
      data-slot="scroll-shadow"
      data-orientation={orientation}
      className={cn(
        orientation === "horizontal"
          ? "overflow-x-auto overscroll-x-contain"
          : "overflow-y-auto overscroll-y-contain",
        hideScrollBar && "no-scrollbar",
        className,
      )}
      style={{ "--scroll-shadow-size": `${size}px`, ...style } as React.CSSProperties}
      {...props}
    >
      {children}
    </div>
  );
}

export { ScrollShadow };
