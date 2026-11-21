"use client";

// Which scene panel is under a horizontal line across the viewport? The nav
// asks at its own middle (to take that scene's colours), the rail at the
// viewport centre (its colours and its active dot). One IntersectionObserver
// per question, with a 1px root band at the line: no scroll listeners.

import { useEffect, useState } from "react";

import { isCoarsePointer } from "@/components/motion/motion";

import type { SceneTone } from "./scenes";

/** Every scene panel carries this attribute (PanelSlide sets it). */
export const PANEL_SELECTOR = "[data-panel]";

export type PanelHit = { id: string; scene: SceneTone };

/**
 * The panel painted on top at the line: of those crossing it, the last in
 * page order (a panel that slides over overlaps the one before it). Null
 * when none crosses it.
 */
export function topmost<T>(
  crossing: ReadonlySet<T>,
  ordered: readonly T[]
): T | null {
  for (let i = ordered.length - 1; i >= 0; i--) {
    if (crossing.has(ordered[i])) return ordered[i];
  }
  return null;
}

/** rootMargin for a 1px band at `line` px from the top of the viewport. */
export function bandMargin(line: number, viewportHeight: number): string {
  const top = Math.min(Math.max(0, Math.round(line)), viewportHeight - 1);
  const bottom = Math.max(0, viewportHeight - top - 1);
  return `-${top}px 0px -${bottom}px 0px`;
}

function hitOf(element: HTMLElement): PanelHit {
  return {
    id: element.id,
    scene: element.dataset.scene === "dark" ? "dark" : "light",
  };
}

/** The viewport's vertical centre: a stable line for usePanelAt. */
export const viewportCentre = () => window.innerHeight / 2;

/**
 * The scene panel under the line `getLine()` px from the top of the viewport,
 * kept while no panel crosses it. Null on the server and before the first
 * report. `getLine` must be stable (module-level or useCallback).
 */
export function usePanelAt(getLine: () => number): PanelHit | null {
  const [hit, setHit] = useState<PanelHit | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const panels = Array.from(
      document.querySelectorAll<HTMLElement>(PANEL_SELECTOR)
    );
    if (panels.length === 0) return;

    const crossing = new Set<HTMLElement>();
    let observer: IntersectionObserver | null = null;

    const report = () => {
      const panel = topmost(crossing, panels);
      if (!panel) return;
      const next = hitOf(panel);
      setHit((prev) =>
        prev?.id === next.id && prev.scene === next.scene ? prev : next
      );
    };

    const build = () => {
      observer?.disconnect();
      crossing.clear();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const panel = entry.target as HTMLElement;
            if (entry.isIntersecting) crossing.add(panel);
            else crossing.delete(panel);
          }
          report();
        },
        { rootMargin: bandMargin(getLine(), window.innerHeight) }
      );
      panels.forEach((panel) => observer!.observe(panel));
    };

    build();

    let width = window.innerWidth;
    let frame = 0;
    const onResize = () => {
      // Touch screens change the viewport height as the browser bars slide
      // away during a scroll. Like ScrollTrigger's ignoreMobileResize, keep
      // the band where it is then: the line moves by a toolbar at most.
      if (isCoarsePointer() && window.innerWidth === width) return;
      width = window.innerWidth;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(build);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [getLine]);

  return hit;
}
