"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

/**
 * ScrollShadow for whole pages, which scroll the window rather than a container: an edge of the
 * page fades into the background only while there is more content above or below. The fades sit
 * just inside the sticky phone header and bottom nav (`--shell-top` / `--shell-bottom`), and cover
 * the main column edge to edge. Wrap the children of `<main>`; the negative margins cancel main's
 * horizontal padding.
 *
 * Unlike ScrollShadow's alpha mask, these are `background`-colored overlays, so use them only on
 * the plain page background.
 */
export function PageScrollShadow({ children }: { children: ReactNode }) {
  const startRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const position = window.scrollY;
      // innerHeight, not clientHeight: it follows the iOS toolbar as it shows and hides.
      const max = root.scrollHeight - window.innerHeight;
      startRef.current?.toggleAttribute("data-visible", position > 1);
      endRef.current?.toggleAttribute("data-visible", max - position > 1);
    };
    const resize = new ResizeObserver(update);
    resize.observe(document.body);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const fade =
    "from-background pointer-events-none absolute inset-x-0 h-(--page-fade) to-transparent opacity-0 data-visible:opacity-100 motion-safe:transition-opacity motion-safe:duration-150";

  return (
    <>
      <div
        aria-hidden="true"
        data-page-fade="start"
        className="sticky top-(--shell-top) z-10 -mx-4 h-0 md:-mx-6 lg:-mx-10"
      >
        <div ref={startRef} className={`${fade} top-0 bg-linear-to-b`} />
      </div>
      {children}
      <div
        aria-hidden="true"
        data-page-fade="end"
        className="sticky bottom-(--shell-bottom) z-10 -mx-4 h-0 md:-mx-6 lg:-mx-10"
      >
        <div ref={endRef} className={`${fade} bottom-0 bg-linear-to-t`} />
      </div>
    </>
  );
}
