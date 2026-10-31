// Ported from vaid-jewellers src/components/three/stage-shell.tsx (V4, its private useInView). Changes: own exported module, rootMargin is an option.

"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

export type UseInViewOptions = {
  /** Grow (or shrink) the viewport box the element is tested against. Default "200px". */
  rootMargin?: string;
  /** False: skip observing and report the element as always in view. Default true. */
  enabled?: boolean;
};

export type InViewState<T extends Element> = {
  ref: RefObject<T | null>;
  /** Inside the viewport (plus `rootMargin`) right now. */
  inView: boolean;
  /** Has been inside it at least once: a latch for "mount once, keep mounted". */
  seen: boolean;
};

/**
 * Visible-in-viewport, plus a latch for "has ever been near the viewport".
 * Attach `ref` to the element to watch. Without IntersectionObserver (old
 * browsers, jsdom) the element counts as always in view.
 */
export function useInView<T extends Element = HTMLDivElement>({
  rootMargin = "200px",
  enabled = true,
}: UseInViewOptions = {}): InViewState<T> {
  const ref = useRef<T>(null);
  const [state, setState] = useState(() => {
    // No observer (old browser, tests): treat as always visible.
    const always =
      !enabled ||
      (typeof window !== "undefined" &&
        typeof IntersectionObserver === "undefined");
    return { inView: always, seen: always };
  });
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setState((s) => ({
          inView: entry.isIntersecting,
          seen: s.seen || entry.isIntersecting,
        })),
      { rootMargin }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, rootMargin]);
  return { ref, ...state };
}
