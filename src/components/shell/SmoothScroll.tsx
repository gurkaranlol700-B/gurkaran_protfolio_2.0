"use client";

import { useEffect, type ReactNode } from "react";

import { startEngine } from "@/components/motion/engine";
import { isQaFreeze } from "@/components/motion/motion";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";

import { installAnchorLinks } from "./anchor-links";

/**
 * Starts the motion engine (Lenis + ScrollTrigger) while motion is allowed
 * and tears it down when it unmounts or motion is switched off; routes
 * in-page links through it. Renders its children as they are: no wrapper
 * element, so nothing here can transform an ancestor of a pin.
 *
 * `?qa=freeze` also sets `html[data-qa="freeze"]`, which zeroes every CSS
 * duration (tokens.css) for screenshots.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const allowed = useMotionAllowed();

  useEffect(() => {
    if (isQaFreeze(window.location.search, undefined)) {
      document.documentElement.dataset.qa = "freeze";
    }
  }, []);

  useEffect(() => (allowed ? startEngine() : undefined), [allowed]);

  useEffect(() => installAnchorLinks(), []);

  return children;
}
