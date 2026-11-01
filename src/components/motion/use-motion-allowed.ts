// Ported from vaid-jewellers src/components/shared/use-motion-allowed.ts (V4). Changes: moved to components/motion; getMotionAllowed exported for non-React callers.

"use client";

import { useSyncExternalStore } from "react";

import { isQaFreeze } from "./motion";
import { getReducedMotion, subscribeReducedMotion } from "./use-reduced-motion";

/**
 * Should anything move? The single switch every animation in every version reads:
 * CSS transitions, GSAP, Lenis smooth scroll and the R3F turntable.
 *
 * Motion is NOT allowed when either
 *   - the visitor's OS asks for reduced motion (Global Constraint 7), or
 *   - a QA run asks the page to hold still, with `?qa=freeze` in the URL or
 *     `document.documentElement.dataset.qa = "freeze"` (screenshots must not catch
 *     a scroll animation or a turning piece half-way).
 *
 * The server snapshot is `false`: nothing animates until the client knows it may,
 * which also means the first paint is the still, poster state.
 *
 * Note: the URL is re-read on popstate and on the data-qa attribute changing;
 * QA tools should load the page with ?qa=freeze rather than push it later.
 */

const listeners = new Set<() => void>();
let teardown: (() => void) | null = null;

const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (listeners.size === 0) {
    const stopReduced = subscribeReducedMotion(notify);
    window.addEventListener("popstate", notify);
    const observer = new MutationObserver(notify);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-qa"],
    });
    teardown = () => {
      stopReduced();
      window.removeEventListener("popstate", notify);
      observer.disconnect();
    };
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      teardown?.();
      teardown = null;
    }
  };
}

function getQaFreeze(): boolean {
  return isQaFreeze(
    window.location.search,
    document.documentElement.dataset.qa
  );
}

/**
 * The same switch, read once, for code outside React: GSAP/Lenis setup, event
 * handlers, an R3F frame callback. False on the server (nothing animates
 * before the client knows it may). Prefer useMotionAllowed in components so
 * they re-render when the setting changes.
 */
export function getMotionAllowed(): boolean {
  if (typeof window === "undefined") return false;
  return !getReducedMotion() && !getQaFreeze();
}

const serverFalse = () => false;

/** False when the visitor prefers reduced motion or QA has frozen the page. */
export function useMotionAllowed(): boolean {
  return useSyncExternalStore(subscribe, getMotionAllowed, serverFalse);
}

/** True only for the QA freeze (not for the OS setting). */
export function useQaFreeze(): boolean {
  return useSyncExternalStore(subscribe, getQaFreeze, serverFalse);
}
