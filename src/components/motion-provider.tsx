"use client";

import { MotionConfig } from "framer-motion";

/**
 * Global motion policy. `reducedMotion="user"` makes every Framer Motion
 * animation in the tree respect prefers-reduced-motion automatically.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
