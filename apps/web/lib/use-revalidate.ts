"use client";

import { useEffect, useRef } from "react";
import { getMutationVersion } from "@/lib/api";

/**
 * Runs `onRevalidate` silently whenever:
 * 1. The user returns to this screen via browser Back/Forward (`bfcache` `pageshow` or SPA `popstate`),
 * 2. The tab or PWA returns to the foreground (`visibilitychange`), or
 * 3. A mutating API request (POST/PUT/PATCH/DELETE) succeeded while this screen was hidden or
 *    suspended in Next.js cache and the screen becomes active again.
 *
 * Pass `enabled = false` while the initial load is still in flight to avoid double-fetching.
 */
export function useRevalidateOnReturn(onRevalidate: () => void, enabled = true): void {
  const ref = useRef(onRevalidate);
  const seenVersion = useRef(getMutationVersion());

  useEffect(() => {
    ref.current = onRevalidate;
  });

  useEffect(() => {
    if (!enabled) return;

    const run = () => {
      seenVersion.current = getMutationVersion();
      ref.current();
    };

    // If a mutation happened while this component was hidden/suspended, refresh immediately.
    if (getMutationVersion() !== seenVersion.current) {
      run();
    }

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) run();
    };
    const onPopState = () => {
      run();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") run();
    };

    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled]);
}
