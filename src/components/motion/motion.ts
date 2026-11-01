// Ported from vaid-jewellers src/components/shared/motion.ts (V4). Changes: moved to components/motion; touch/coarse pointer helpers added (isCoarsePointer, isTouchFirst).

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

/** A touch screen (or other imprecise pointer): size hit targets and GPU work for it. */
export const COARSE_POINTER_QUERY = "(pointer: coarse)";

/**
 * Treat the device as a phone: a coarse or hover-less pointer, or a screen
 * narrower than 1024px (a small desktop window too, on purpose).
 */
export const TOUCH_FIRST_QUERY =
  "(hover: none), (pointer: coarse), (max-width: 1023.98px)";

function matches(query: string): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(query).matches === true
  );
}

/**
 * True on a coarse (touch) pointer, read now. The one place that decides
 * "touch": the 3D stage caps its resolution with it, and isTouchFirst builds
 * on it. False on the server and without matchMedia.
 */
export function isCoarsePointer(): boolean {
  return matches(COARSE_POINTER_QUERY);
}

/**
 * isCoarsePointer, widened to hover-less devices and narrow screens (see
 * TOUCH_FIRST_QUERY): the mount gate waits for a first interaction there.
 */
export function isTouchFirst(): boolean {
  return isCoarsePointer() || matches(TOUCH_FIRST_QUERY);
}
