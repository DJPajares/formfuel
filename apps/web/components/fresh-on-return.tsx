"use client";

import { Fragment, type ReactNode, useEffect, useState } from "react";

/**
 * Starts its children fresh each time the person comes back to the page.
 *
 * With Cache Components, Next.js hides a page the person leaves (React `<Activity>`) instead of
 * unmounting it, so its state survives. An auth form that navigated away mid-submit would come
 * back still "busy": after signing out, the sign-in button showed "Signing in…" untouched.
 * Effects clean up when the page is hidden, so bumping the key there remounts the form before
 * it is shown again.
 */
export function FreshOnReturn({ children }: { children: ReactNode }) {
  const [visit, setVisit] = useState(0);
  useEffect(() => () => setVisit((count) => count + 1), []);
  return <Fragment key={visit}>{children}</Fragment>;
}
