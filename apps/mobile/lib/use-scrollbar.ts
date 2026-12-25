import { useEffect, useState } from "react";

/** Long enough for the scroll bar to fade by itself. */
const FADED = 1000;

/**
 * A scroll bar that only shows while a finger scrolls. Android else also shows it for a moment each
 * time a screen opens. Spread it on the scroll view or list.
 */
export function useScrollbar() {
  const [shown, setShown] = useState(false);
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (moving || !shown) return;
    const timer = setTimeout(() => setShown(false), FADED);
    return () => clearTimeout(timer);
  }, [moving, shown]);
  const start = () => {
    setShown(true);
    setMoving(true);
  };
  const stop = () => setMoving(false);
  return {
    showsVerticalScrollIndicator: shown,
    onScrollBeginDrag: start,
    onScrollEndDrag: stop,
    onMomentumScrollBegin: start,
    onMomentumScrollEnd: stop,
  };
}
