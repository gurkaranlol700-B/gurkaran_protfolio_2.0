// Ported from vaid-jewellers src/components/v4/use-mount-gate.ts (V4). Changes: interactions inside [data-intro] no longer open the gate.

"use client";

import { useSyncExternalStore } from "react";

/**
 * When may heavy work (three.js, R3F, an HDR) start loading?
 *
 * - Desktop (fine pointer, wide screen): once the page has loaded and the
 *   browser has had an idle moment, so it never competes with the LCP poster.
 * - Phones and touch screens: on the visitor's first touch, scroll, key or
 *   wheel. Until then a stage shows its poster. Compiling a 3D scene is one long
 *   main-thread task on a phone; starting it unasked would block the page while
 *   it first settles.
 *
 * Interactions inside the intro (`[data-intro]`) do not count: tapping "skip"
 * must not start the 3D compile behind it.
 *
 * Server snapshot: false (the poster is always the first paint).
 */

let open = false;
let scheduled = false;
const listeners = new Set<() => void>();

const IDLE_TIMEOUT_MS = 1500;
const TOUCH_FIRST = "(hover: none), (pointer: coarse), (max-width: 1023.98px)";
const INTERACTIONS = [
  "pointerdown",
  "touchstart",
  "keydown",
  "wheel",
  "scroll",
];

function release() {
  if (open) return;
  open = true;
  listeners.forEach((listener) => listener());
}

function whenIdle() {
  if (typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(release, { timeout: IDLE_TIMEOUT_MS });
  else window.setTimeout(release, 200);
}

function isInsideIntro(target: EventTarget | null): boolean {
  if (typeof Node === "undefined" || !(target instanceof Node)) return false;
  const element = target instanceof Element ? target : target.parentElement;
  return element?.closest("[data-intro]") != null;
}

function onFirstInteraction(event: Event) {
  // Layout libraries (ScrollTrigger's refresh) can fire a scroll event at the top
  // of the page while measuring. That is not the visitor: wait for a real move.
  if (event.type === "scroll" && !(window.scrollY > 0)) return;
  if (isInsideIntro(event.target)) return;
  INTERACTIONS.forEach((type) =>
    window.removeEventListener(type, onFirstInteraction, true)
  );
  whenIdle();
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  const touchFirst = window.matchMedia?.(TOUCH_FIRST).matches === true;
  if (touchFirst) {
    INTERACTIONS.forEach((type) =>
      window.addEventListener(type, onFirstInteraction, {
        capture: true,
        passive: true,
      })
    );
    return;
  }
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  schedule();
  return () => listeners.delete(listener);
}

const getSnapshot = () => open;
const getServerSnapshot = () => false;

/** True once heavy 3D may load: after-load idle on desktop, first interaction on touch. */
export function useMountGate(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
