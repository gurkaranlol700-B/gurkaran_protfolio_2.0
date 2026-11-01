// Ported from vaid-jewellers src/components/v4/home/after-load.ts (V4). Changes: none (moved to components/motion).

"use client";

import { useSyncExternalStore } from "react";

/**
 * True once the page has loaded and the browser has had an idle moment. Work that
 * must never compete with the first paint (the curtain's video, GSAP for the
 * bridal scroll) waits for it. Server snapshot: false, so the first paint is
 * always the still state.
 */

const IDLE_TIMEOUT_MS = 2000;

let ready = false;
let armed = false;
const listeners = new Set<() => void>();

function release() {
  if (ready) return;
  ready = true;
  listeners.forEach((listener) => listener());
}

function whenIdle() {
  if (typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(release, { timeout: IDLE_TIMEOUT_MS });
  else window.setTimeout(release, 200);
}

function arm() {
  if (armed) return;
  armed = true;
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  arm();
  return () => listeners.delete(listener);
}

const getReady = () => ready;
const serverFalse = () => false;

export function useAfterLoad(): boolean {
  return useSyncExternalStore(subscribe, getReady, serverFalse);
}
