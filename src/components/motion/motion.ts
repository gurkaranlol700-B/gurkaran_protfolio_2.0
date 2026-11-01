// Ported from vaid-jewellers src/components/shared/motion.ts (V4). Changes: none (moved to components/motion).

/**
 * Motion switches as plain values and functions (no React, no "use client"), for
 * server code, GSAP/Lenis setup and tests. The hooks live in use-motion-allowed.ts
 * and use-reduced-motion.ts.
 */

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Pure check, exported for tests and for non-React code (GSAP setup, etc.). */
export function isQaFreeze(
  search: string,
  qaAttribute: string | undefined
): boolean {
  if (qaAttribute === "freeze") return true;
  return new URLSearchParams(search).get("qa") === "freeze";
}
