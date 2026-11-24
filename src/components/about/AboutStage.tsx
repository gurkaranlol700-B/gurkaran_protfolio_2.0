"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { refreshAll, useEngine, type Engine } from "@/components/motion/engine";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";

import {
  CONTENT_SCROLL_AT,
  GROW_END,
  LINE_STAGGER_MS,
  PIN_LENGTH,
  PIN_QUERY,
  SCRUB,
  clipPathOf,
  contentShownAt,
  fitsIn,
  growAt,
  insetAt,
  refreshPriorityFor,
  shadeAt,
  wordShiftAt,
} from "./about-motion";

/*
 * The About scene's motion. The server renders the scene in its static
 * layout (the full card: what phones, reduced motion, ?qa=freeze and no-JS
 * visitors see); this island only enhances it, through data attributes the
 * CSS reads:
 *
 *   stage[data-mode="pin"]          tablet and desktop with the engine: the
 *                                   stage becomes a 100svh pinned panel and
 *                                   the card grows (about-motion.ts)
 *   stage[data-content]             "hidden" | "shown": the content's lines,
 *                                   switched at 90% grown
 *   line[data-reveal]               "pending" | "in": the phone fade-up
 *
 * The parts are found by data attributes, so the markup stays server-only.
 */

const LINE = "[data-about-line]";

export type AboutStageProps = {
  className?: string;
  children: ReactNode;
};

export function AboutStage({ className, children }: AboutStageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const engine = useEngine();
  const motionAllowed = useMotionAllowed();

  // Phones: the static card's lines fade up as they scroll in.
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !motionAllowed) return;
    return armReveal(stage);
  }, [motionAllowed]);

  // Tablet and desktop: pin the stage and grow the card. The engine is null
  // under reduced motion and ?qa=freeze, so those keep the static card.
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !engine) return;
    const media = engine.gsap.matchMedia();
    media.add(PIN_QUERY, () => buildPin(stage, engine));
    return () => media.revert();
  }, [engine]);

  return (
    <div ref={ref} className={className} data-about-stage="">
      {children}
    </div>
  );
}

/**
 * Hide the lines that start below the fold and bring each in as it enters
 * (lines entering together stagger by 60ms). Lines already on screen are
 * left alone, so nothing visible blinks. Returns the teardown, which shows
 * everything again.
 */
export function armReveal(stage: HTMLElement): () => void {
  const noop = () => {};
  if (
    typeof IntersectionObserver === "undefined" ||
    typeof window.matchMedia !== "function" ||
    window.matchMedia(PIN_QUERY).matches
  ) {
    return noop;
  }
  const lines = Array.from(stage.querySelectorAll<HTMLElement>(LINE));
  const below = lines.filter(
    (line) => line.getBoundingClientRect().top >= window.innerHeight
  );
  if (below.length === 0) return noop;

  below.forEach((line) => line.setAttribute("data-reveal", "pending"));
  const observer = new IntersectionObserver(
    (entries) => {
      let order = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const line = entry.target as HTMLElement;
        line.style.setProperty(
          "--reveal-delay",
          `${order * LINE_STAGGER_MS}ms`
        );
        order += 1;
        line.setAttribute("data-reveal", "in");
        observer.unobserve(line);
      }
    },
    { rootMargin: "0px 0px -8% 0px" }
  );
  below.forEach((line) => observer.observe(line));

  return () => {
    observer.disconnect();
    below.forEach((line) => {
      line.removeAttribute("data-reveal");
      line.style.removeProperty("--reveal-delay");
    });
  };
}

/**
 * Switch the stage to its pinned layout and scrub the grow. Runs inside a
 * gsap.matchMedia context, which reverts the timeline, its ScrollTrigger
 * (and pin spacer) and every inline style when the query stops matching;
 * the returned function undoes the rest. If the content does not fit the
 * pinned panel (a very short window), the stage stays static instead.
 */
export function buildPin(
  stage: HTMLElement,
  { gsap, lenis }: Engine
): (() => void) | undefined {
  const find = (selector: string) => stage.querySelector<HTMLElement>(selector);
  const card = find("[data-about-card]");
  const content = find("[data-about-content]");
  const shade = find("[data-about-shade]");
  const left = find('[data-about-word="left"]');
  const right = find('[data-about-word="right"]');
  if (!card || !content || !shade || !left || !right) return undefined;

  stage.dataset.mode = "pin";
  if (!fitsIn(content.scrollHeight, content.clientHeight)) {
    delete stage.dataset.mode;
    return undefined;
  }
  stage.dataset.content = "hidden";

  let shown = false;
  const shift = () => wordShiftAt(1, window.innerWidth);
  const timeline = gsap.timeline({
    defaults: { ease: "none" },
    onUpdate: () => {
      const next = contentShownAt(growAt(timeline.progress()));
      if (next === shown) return;
      shown = next;
      stage.dataset.content = next ? "shown" : "hidden";
    },
    scrollTrigger: {
      trigger: stage,
      pin: true,
      start: "top top",
      // the stage is 100svh tall, so this is 150svh
      end: () => `+=${stage.offsetHeight * PIN_LENGTH}`,
      scrub: SCRUB,
      invalidateOnRefresh: true,
      refreshPriority: refreshPriorityFor("about"),
    },
  });
  timeline
    .fromTo(
      card,
      { clipPath: clipPathOf(insetAt(0)) },
      { clipPath: clipPathOf(insetAt(1)), duration: GROW_END },
      0
    )
    .fromTo(left, { x: 0 }, { x: () => -shift(), duration: GROW_END }, 0)
    .fromTo(right, { x: 0 }, { x: () => shift(), duration: GROW_END }, 0)
    .fromTo(
      shade,
      { opacity: shadeAt(0) },
      { opacity: shadeAt(1), duration: GROW_END },
      0
    )
    // hold the full panel for the rest of the pin
    .to({}, { duration: 1 - GROW_END }, GROW_END);

  // Keyboard focus landing in content that is still hidden (a link inside
  // the small card) jumps to where the card is full and the content in.
  const onFocusIn = (event: FocusEvent) => {
    const trigger = timeline.scrollTrigger;
    if (shown || !trigger || !content.contains(event.target as Node)) return;
    lenis.scrollTo(
      trigger.start + (trigger.end - trigger.start) * CONTENT_SCROLL_AT,
      { immediate: true }
    );
  };
  stage.addEventListener("focusin", onFocusIn);

  refreshAll();

  return () => {
    stage.removeEventListener("focusin", onFocusIn);
    delete stage.dataset.mode;
    delete stage.dataset.content;
  };
}
