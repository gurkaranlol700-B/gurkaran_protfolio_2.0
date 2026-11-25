"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { useEngine, type Engine } from "@/components/motion/engine";
import { useMotionAllowed } from "@/components/motion/use-motion-allowed";
import { refreshPriorityFor } from "@/components/shell/scenes";

import {
  CONTENT_SCROLL_AT,
  GROW_END,
  LINE_STAGGER_MS,
  PIN_LENGTH,
  PIN_QUERY,
  SCRUB,
  clipPathOf,
  contentShownAt,
  fitsAtRest,
  growAt,
  insetAt,
  pictureStartScale,
  SCRIM_FROM,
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
    return whilePinnable(stage, engine);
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
 * Mount the pin while PIN_QUERY matches and take it down when it stops (or on
 * teardown). A plain media query listener rather than gsap.matchMedia: the
 * pin's own gsap.context must be the only thing that reverts it (a context
 * created inside matchMedia's is reverted a second time by it, which left the
 * card's starting clip-path behind on a mid-pin resize).
 */
export function whilePinnable(stage: HTMLElement, engine: Engine): () => void {
  const query = window.matchMedia(PIN_QUERY);
  let unmount: (() => void) | undefined;
  const sync = () => {
    if (query.matches && !unmount) {
      unmount = mountPin(stage, engine);
    } else if (!query.matches && unmount) {
      unmount();
      unmount = undefined;
      engine.ScrollTrigger.sort();
      engine.ScrollTrigger.refresh();
    }
  };
  sync();
  query.addEventListener("change", sync);
  return () => {
    query.removeEventListener("change", sync);
    unmount?.();
    unmount = undefined;
  };
}

/**
 * Does the content fit the pinned panel at rest? Measured from its computed
 * layout (fitsAtRest), never from scrollHeight: that counts transforms, and
 * the lines sit 20px low while hidden (or are on their way up or down), so
 * the same window measured differently from one refresh to the next and
 * flipped between the pin and the static card.
 */
function contentFits(content: HTMLElement): boolean {
  return fitsAtRest(getComputedStyle(content));
}

/**
 * Keep the pin while the content fits the pinned panel. The fit is checked
 * again after every ScrollTrigger refresh (a resize, the fonts arriving, the
 * intro ending), so a later font swap or a shorter window drops back to the
 * static card instead of clipping text, and a taller one pins again. The
 * fit is read from layout (contentFits), so a refresh that changes nothing
 * changes nothing: the lines' entrance, mid-scrub or not, never flips it.
 * Returns its teardown.
 */
export function mountPin(stage: HTMLElement, engine: Engine): () => void {
  // the engine's refreshAll(), on the engine this pin was built with
  const refresh = () => {
    engine.ScrollTrigger.sort();
    engine.ScrollTrigger.refresh();
  };
  let undo = buildPin(stage, engine);
  let busy = false;
  const content = stage.querySelector<HTMLElement>("[data-about-content]");

  const recheck = () => {
    if (busy) return;
    busy = true;
    try {
      if (undo) {
        if (!content || contentFits(content)) return;
        undo();
        undo = undefined;
        refresh();
      } else {
        undo = buildPin(stage, engine);
        if (undo) refresh();
      }
    } finally {
      busy = false;
    }
  };

  if (undo) refresh();
  engine.ScrollTrigger.addEventListener("refresh", recheck);

  return () => {
    engine.ScrollTrigger.removeEventListener("refresh", recheck);
    undo?.();
    undo = undefined;
  };
}

/**
 * Switch the stage to its pinned layout and scrub the grow. Returns the
 * function that takes it all back (its gsap.context: the timeline, its
 * ScrollTrigger and pin spacer, every inline style; then the attributes), or
 * undefined, leaving the stage static, when the content does not fit the
 * pinned panel.
 */
export function buildPin(
  stage: HTMLElement,
  { gsap, lenis }: Engine
): (() => void) | undefined {
  const find = (selector: string) => stage.querySelector<HTMLElement>(selector);
  const card = find("[data-about-card]");
  const picture = find("[data-about-card] picture");
  const scrim = find("[data-about-scrim]");
  const content = find("[data-about-content]");
  const shade = find("[data-about-shade]");
  const left = find('[data-about-word="left"]');
  const right = find('[data-about-word="right"]');
  if (!card || !picture || !scrim || !content || !shade || !left || !right)
    return undefined;

  // measured in the pin layout, by its rows (no transform counts)
  stage.dataset.mode = "pin";
  if (!contentFits(content)) {
    delete stage.dataset.mode;
    return undefined;
  }
  stage.dataset.content = "hidden";

  let shown = false;
  let trigger: { start: number; end: number } | undefined;
  const shift = () => wordShiftAt(1, window.innerWidth);
  const startScale = () =>
    pictureStartScale(stage.offsetWidth, stage.offsetHeight);

  const context = gsap.context(() => {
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
      // the whole robot in the small card, growing with it
      .fromTo(
        picture,
        { scale: () => startScale() },
        { scale: 1, duration: GROW_END },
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
      // the scrim stays off the small card and comes in for the columns
      .fromTo(
        scrim,
        { opacity: 0 },
        { opacity: 1, duration: GROW_END * (1 - SCRIM_FROM) },
        GROW_END * SCRIM_FROM
      )
      // hold the full panel for the rest of the pin
      .to({}, { duration: 1 - GROW_END }, GROW_END);
    trigger = timeline.scrollTrigger;
  });

  // Keyboard focus landing in content that is still hidden (a link inside
  // the small card) jumps to where the card is full and the content in.
  const onFocusIn = (event: FocusEvent) => {
    if (shown || !trigger || !content.contains(event.target as Node)) return;
    lenis.scrollTo(
      trigger.start + (trigger.end - trigger.start) * CONTENT_SCROLL_AT,
      { immediate: true }
    );
  };
  stage.addEventListener("focusin", onFocusIn);

  return () => {
    stage.removeEventListener("focusin", onFocusIn);
    context.revert();
    delete stage.dataset.mode;
    delete stage.dataset.content;
  };
}
