"use client";

import { domAnimation, LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

/**
 * Global motion configuration: loads only the lightweight `domAnimation` feature set (enforced by
 * `strict` so components import `m` from `motion/react-m`) and honors `prefers-reduced-motion`
 * everywhere (PRD §4.5).
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
