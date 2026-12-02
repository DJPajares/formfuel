"use client";

import { type ReactNode, useLayoutEffect, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * ScrollShadow for whole pages, which scroll the window rather than a container: an edge of the
 * page fades into the background only while there is more content above or below. The fades sit
 * just inside the sticky phone header and bottom nav, and cover the main column edge to edge.
 * Wrap the children of `<main>`; the negative margins cancel main's horizontal padding.
 */
export function PageScrollShadow({ children }: { children: ReactNode }) {
  const [edges, setEdges] = useState({ start: false, end: false });

  useLayoutEffect(() => {
    const root = document.documentElement;
    const update = () => {
      const position = window.scrollY;
      const max = root.scrollHeight - window.innerHeight;
      const start = position > 1;
      const end = max - position > 1;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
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
    "pointer-events-none absolute inset-x-0 h-12 from-background to-transparent motion-safe:transition-opacity motion-safe:duration-150";

  return (
    <>
      <div
        aria-hidden="true"
        className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-4 h-0 md:top-0 md:-mx-6 lg:-mx-10"
      >
        <div
          className={cn(fade, "top-0 bg-linear-to-b", edges.start ? "opacity-100" : "opacity-0")}
        />
      </div>
      {children}
      <div
        aria-hidden="true"
        className="sticky bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-10 -mx-4 h-0 md:bottom-0 md:-mx-6 lg:-mx-10"
      >
        <div
          className={cn(fade, "bottom-0 bg-linear-to-t", edges.end ? "opacity-100" : "opacity-0")}
        />
      </div>
    </>
  );
}
