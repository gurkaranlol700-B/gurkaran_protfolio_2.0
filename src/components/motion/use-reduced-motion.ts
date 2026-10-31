// Ported from vaid-jewellers src/components/shared/use-reduced-motion.ts (V4). Changes: none (moved to components/motion).

"use client";

import { useSyncExternalStore } from "react";

import { REDUCED_MOTION_QUERY } from "./motion";

/**
 * The OS-level "reduce motion" accessibility setting, live.
 *
 * Ported from ReRead's usePrefersReducedMotion. useSyncExternalStore is React's
 * API for subscribing to outside state like matchMedia: it keeps render pure, and
 * the server snapshot (false: "we don't know, assume not") avoids a hydration
 * mismatch. One matchMedia listener is shared by every component that asks.
 */

const listeners = new Set<() => void>();
let mql: MediaQueryList | null = null;

const notify = () => listeners.forEach((listener) => listener());

export function subscribeReducedMotion(listener: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    return () => {};
  if (listeners.size === 0) {
    mql = window.matchMedia(REDUCED_MOTION_QUERY);
    mql.addEventListener("change", notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && mql) {
      mql.removeEventListener("change", notify);
      mql = null;
    }
  };
}

export function getReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    return false;
  return (mql ?? window.matchMedia(REDUCED_MOTION_QUERY)).matches;
}

const getServerSnapshot = () => false;

/** True when the visitor's OS asks for reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerSnapshot
  );
}
