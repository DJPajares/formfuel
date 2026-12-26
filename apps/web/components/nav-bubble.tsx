import { NAV_NOTCH } from "@formfuel/shared";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * The phone's bottom bar behind its four tabs: a floating bar with a notch, and a circle in it that
 * slides to the current tab. Only transforms move, so it stays smooth while the next page renders.
 * Sizes are NAV_BAR's, which the native app draws with too.
 */
export function NavBubble({ index, coach }: { index: number; coach: boolean }) {
  const none = index < 0;
  // With no current tab it closes, and opens again, where it was.
  const [last, setLast] = useState(Math.max(0, index));
  if (!none && index !== last) setLast(index);
  // As wide as one tab, so a whole step is 100%.
  const slide = "ease-nav w-1/4 transition-transform duration-350";
  const at = { transform: `translateX(${last * 100}%)` };

  const layer = (path: string, fill: string) => (
    <div className={slide} style={at}>
      <svg
        viewBox={NAV_NOTCH.viewBox}
        width={NAV_NOTCH.width}
        height={NAV_NOTCH.height}
        className={cn("relative left-1/2 max-w-none transition-transform duration-200", fill)}
        style={{ transform: `translate(-50%, ${none ? -NAV_NOTCH.away : 0}px)` }}
      >
        <path d={path} />
      </svg>
    </div>
  );

  return (
    <div aria-hidden="true" className="pointer-events-none md:hidden">
      <div className="absolute inset-0 -z-1 rounded-[20px] shadow-[0_8px_24px_-6px_rgb(0_0_0/0.28)]" />
      <div className="absolute inset-0 -z-1 overflow-hidden rounded-[20px] px-5">
        {layer(NAV_NOTCH.outline, "fill-border")}
      </div>
      <div className="absolute inset-px -z-1 overflow-hidden rounded-[19px] px-[19px]">
        {layer(NAV_NOTCH.surface, "fill-surface")}
      </div>
      <div className="absolute inset-x-5 -top-[18px] z-1">
        <div className={slide} style={at}>
          <div className={cn("transition-transform duration-200", none && "scale-0")}>
            <div
              key={last}
              className={cn(
                "mx-auto size-12 rounded-full motion-safe:animate-[nav-pop_350ms_ease-out]",
                coach ? "bg-coach" : "bg-primary",
              )}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
