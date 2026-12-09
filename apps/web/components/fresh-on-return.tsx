"use client";

import { Fragment, type ReactNode, useLayoutEffect, useState } from "react";

/**
 * Starts its children fresh each time the person comes back to the page.
 *
 * With Cache Components, Next.js hides a page the person leaves (React `<Activity>`) instead of
 * unmounting it, so its state survives. An auth form that navigated away mid-submit would come
 * back still "busy": after signing out, the sign-in button showed "Signing in…" untouched.
 * Layout effects clean up when the page is hidden, so bumping the key there remounts the form
 * before it is shown again.
 *
 * In dev, StrictMode remounts the children once on first load, so only wrap components whose
 * mount effects are safe to run twice.
 */
export function FreshOnReturn({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((count) => count + 1), []);
  return <Fragment key={visit}>{children}</Fragment>;
}
