import type { Transition, Variants } from "motion/react";

/** Fast, tactile spring for live-mode transitions, banners, and spotlight cards. */
export const SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 460,
  damping: 34,
  mass: 0.8,
};

/** Calm, grounded spring for page and section entrances. */
export const SPRING_GENTLE: Transition = {
  type: "spring",
  stiffness: 340,
  damping: 30,
};

/** Crisp micro-pop for completed set checkmarks and milestone badges. */
export const SPRING_POP: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 24,
  mass: 0.7,
};

/** Critically damped spring for SVG progress rings so they never overshoot 100%. */
export const SPRING_RING: Transition = {
  type: "spring",
  stiffness: 180,
  damping: 26,
  mass: 0.9,
};

/** Fast ease-out for exiting overlays, rest bars, and transient banners. */
export const EXIT_TRANSITION: Transition = {
  duration: 0.16,
  ease: [0.22, 1, 0.36, 1],
};

/** Parent variants for subtle, rapid staggered section entrances. */
export const STAGGER_CONTAINER: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.045,
    },
  },
};

/** Child variants paired with `STAGGER_CONTAINER`. */
export const FADE_UP_ITEM: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: SPRING_GENTLE,
  },
};
