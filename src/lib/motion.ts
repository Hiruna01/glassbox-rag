import type { Transition, Variants } from "framer-motion";

/**
 * Motion primitives for the instrument. One easing, three speeds —
 * everything in the app moves the same way.
 */
export const EASE = [0.22, 1, 0.36, 1] as const;

export const DURATION = {
  fast: 0.16,
  base: 0.32,
  slow: 0.55,
} as const;

/** Default transition for entrances and property changes. */
export const baseTransition: Transition = {
  duration: DURATION.base,
  ease: EASE,
};

/** Shared-layout transition — use on `layout` / `layoutId` elements
 *  (expanding a stage card, moving the active pill in a tab group). */
export const layoutTransition: Transition = {
  layout: { duration: DURATION.base, ease: EASE },
};

/** Fade + rise entrance for panels, cards and rows. */
export const fadeRise: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: baseTransition },
};

/** Bare fade for chrome that shouldn't move (top bar, rails). */
export const fade: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: baseTransition },
};

/** Parent orchestrator — staggers `fadeRise`/`fade` children. */
export const stagger = (delayChildren = 0.04, staggerChildren = 0.05): Variants => ({
  hidden: {},
  show: { transition: { delayChildren, staggerChildren } },
});

/**
 * Stage-activate pulse. Animate a stage card to `"active"` with
 * `custom={stage.cssVar}` and it flashes its border in the stage colour
 * with a barely-there scale breath, then settles.
 *
 *   <motion.div variants={stageActivate} custom="var(--color-stage-retrieval)"
 *     animate={running ? "active" : "idle"} />
 */
export const stageActivate: Variants = {
  idle: { scale: 1, borderColor: "var(--color-hairline)" },
  active: (stageColor: string) => ({
    scale: [1, 1.012, 1],
    borderColor: [
      "var(--color-hairline)",
      stageColor,
      "var(--color-hairline)",
    ],
    transition: { duration: 0.6, ease: EASE },
  }),
};
