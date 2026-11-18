"use client";

/**
 * The site's one motion engine: a single GSAP + ScrollTrigger + Lenis
 * instance, shared by every scene. Wired as V4's v3/motion.tsx: the GSAP
 * ticker drives `lenis.raf`, and every Lenis scroll updates ScrollTrigger.
 *
 *   startEngine()      SmoothScroll calls it on mount; returns the teardown.
 *   getEngine()        { lenis, gsap, ScrollTrigger } once loaded, else null.
 *                      Null on the server, under reduced motion and with
 *                      ?qa=freeze: the page then scrolls natively.
 *   useEngine()        the same, as a hook that re-renders when it loads.
 *   stopScroll(reason) / startScroll(reason)
 *                      hold / release a scroll lock; scrolling stops while
 *                      any reason holds one (the intro, the phone menu).
 *   scrollToId(id)     Lenis when present, else scrollIntoView (smooth only
 *                      when motion is allowed).
 *   refreshAll()       ScrollTrigger.sort() then one refresh().
 *
 * The intro talks to it with window events: `intro:start` holds the "intro"
 * lock, `intro:end` releases it and refreshes. Fonts arriving refresh too.
 *
 * Rules (master plan section 7): no ScrollTrigger `snap` with Lenis; no
 * transform, filter or contain on any ancestor of a pin. Touch scrolling
 * stays native (`syncTouch: false`); Lenis smooths the wheel only.
 */

import type Lenis from "lenis";
import { useSyncExternalStore } from "react";

import { getMotionAllowed } from "./use-motion-allowed";

type Gsap = typeof import("gsap").gsap;
type ScrollTriggerStatic = typeof import("gsap/ScrollTrigger").ScrollTrigger;

export type Engine = {
  lenis: Lenis;
  gsap: Gsap;
  ScrollTrigger: ScrollTriggerStatic;
};

export const INTRO_START = "intro:start";
export const INTRO_END = "intro:end";
/** Dispatched by the footer's REPLAY INTRO pill; the intro listens. */
export const INTRO_REPLAY = "intro:replay";

/** The intro's lock is released after this long even if `intro:end` never comes. */
export const INTRO_LOCK_MAX_MS = 9000;

/** Lenis options (touch stays native: only the wheel is smoothed). */
export const LENIS_OPTIONS = {
  lerp: 0.1,
  smoothWheel: true,
  syncTouch: false,
} as const;

let engine: Engine | null = null;
let teardown: (() => void) | null = null;
/** Bumped by destroyEngine, so a load still in flight knows it was cancelled. */
let generation = 0;
const locks = new Set<string>();
const listeners = new Set<() => void>();
let introTimer: ReturnType<typeof setTimeout> | undefined;

function notify() {
  listeners.forEach((listener) => listener());
}

/* --- scroll locks --------------------------------------------------------- */

/** Native-scroll lock (no Lenis yet, or none at all): cancel wheel and touch moves. */
function blockNativeScroll(event: Event) {
  const target = event.target;
  if (target instanceof Element && target.closest("[data-lenis-prevent]"))
    return;
  if (event.cancelable) event.preventDefault();
}

let nativeBlocked = false;

function setNativeBlock(on: boolean) {
  if (typeof window === "undefined" || on === nativeBlocked) return;
  nativeBlocked = on;
  const method = on ? "addEventListener" : "removeEventListener";
  window[method]("wheel", blockNativeScroll, { passive: false });
  window[method]("touchmove", blockNativeScroll, { passive: false });
}

/**
 * Make the scroller match the locks. With Lenis, stop/start it (it cancels
 * wheel and touch input while stopped). Without, cancel wheel and touch moves
 * ourselves, so nothing scrolls under the intro before Lenis has loaded.
 * Neither hides the scrollbar, which would shift the page sideways.
 */
function applyLocks() {
  const locked = locks.size > 0;
  if (engine) {
    setNativeBlock(false);
    if (locked) engine.lenis.stop();
    else engine.lenis.start();
  } else {
    setNativeBlock(locked);
  }
}

/** Hold a scroll lock. Scrolling stops while any reason holds one. */
export function stopScroll(reason = "app"): void {
  locks.add(reason);
  applyLocks();
}

/** Release a scroll lock taken with the same reason. */
export function startScroll(reason = "app"): void {
  locks.delete(reason);
  applyLocks();
}

/** True while any scroll lock is held. */
export function isScrollStopped(): boolean {
  return locks.size > 0;
}

/* --- refresh and scrolling ------------------------------------------------ */

/** Re-order the triggers by refreshPriority / DOM order, then measure once. */
export function refreshAll(): void {
  if (!engine) return;
  engine.ScrollTrigger.sort();
  engine.ScrollTrigger.refresh();
}

/**
 * Scroll to the element with this id: Lenis when it runs (it honours
 * scroll-margin-top), else scrollIntoView, smooth only when motion is allowed.
 * Returns false when there is no such element.
 */
export function scrollToId(id: string): boolean {
  if (typeof document === "undefined") return false;
  const element = document.getElementById(id);
  if (!element) return false;
  if (engine) {
    engine.lenis.scrollTo(element);
  } else {
    element.scrollIntoView({
      behavior: getMotionAllowed() ? "smooth" : "auto",
      block: "start",
    });
  }
  return true;
}

/* --- the engine ----------------------------------------------------------- */

/** The loaded engine, or null (not loaded yet / motion not allowed / server). */
export function getEngine(): Engine | null {
  return engine;
}

/** Subscribe to the engine loading or going away. */
export function subscribeEngine(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const serverNull = () => null;

/** The engine for components: null until it loads, and always when motion is off. */
export function useEngine(): Engine | null {
  return useSyncExternalStore(subscribeEngine, getEngine, serverNull);
}

type Libraries = [
  typeof import("gsap"),
  typeof import("gsap/ScrollTrigger"),
  typeof import("lenis"),
];
let libraries: Promise<Libraries> | null = null;

/** One shared download of the three chunks; a failed one may be retried. */
function loadLibraries(): Promise<Libraries> {
  libraries ??= Promise.all([
    import("gsap"),
    import("gsap/ScrollTrigger"),
    import("lenis"),
  ]).catch((error: unknown) => {
    libraries = null;
    throw error;
  });
  return libraries;
}

/**
 * Load GSAP, ScrollTrigger and Lenis (separate chunks, off the first paint)
 * and wire them together, once. Resolves null when motion is not allowed,
 * the chunks failed to load (the page keeps native scroll), or the engine was
 * torn down while loading.
 */
export async function createEngine(): Promise<Engine | null> {
  if (typeof window === "undefined" || !getMotionAllowed()) return null;
  if (engine) return engine;
  const loadGeneration = generation;

  let loaded: Libraries;
  try {
    loaded = await loadLibraries();
  } catch {
    return null;
  }
  if (loadGeneration !== generation || !getMotionAllowed()) return null;
  if (engine) return engine;
  const [{ gsap }, { ScrollTrigger }, { default: LenisClass }] = loaded;

  gsap.registerPlugin(ScrollTrigger);
  ScrollTrigger.config({ ignoreMobileResize: true });

  const lenis = new LenisClass({ ...LENIS_OPTIONS });
  lenis.on("scroll", ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  engine = { lenis, gsap, ScrollTrigger };
  teardown = () => {
    gsap.ticker.remove(tick);
    gsap.ticker.lagSmoothing(500, 33);
    lenis.destroy();
    ScrollTrigger.getAll().forEach((trigger) => trigger.kill());
  };

  applyLocks();
  // Fonts that arrived before the engine still change what triggers measure.
  void document.fonts?.ready.then(refreshAll);
  notify();
  return engine;
}

/** Tear the engine down (and cancel a load in flight). Locks are kept. */
export function destroyEngine(): void {
  generation += 1;
  const done = teardown;
  teardown = null;
  engine = null;
  done?.();
  applyLocks();
  notify();
}

/** Start loading the engine; returns the teardown (for a React effect). */
export function startEngine(): () => void {
  void createEngine();
  return destroyEngine;
}

/* --- intro and font events ------------------------------------------------ */

function onIntroStart() {
  clearTimeout(introTimer);
  stopScroll("intro");
  introTimer = setTimeout(onIntroEnd, INTRO_LOCK_MAX_MS);
}

function onIntroEnd() {
  clearTimeout(introTimer);
  introTimer = undefined;
  startScroll("intro");
  refreshAll();
}

// Listen from the moment this module loads, before any component mounts: the
// intro can announce itself in an effect that runs before SmoothScroll's.
if (typeof window !== "undefined") {
  window.addEventListener(INTRO_START, onIntroStart);
  window.addEventListener(INTRO_END, onIntroEnd);
  void document.fonts?.ready.then(refreshAll);
}
