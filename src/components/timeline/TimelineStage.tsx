"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { useEngine, type Engine } from "@/components/motion/engine";
import { refreshPriorityFor } from "@/components/shell/scenes";

import {
  GHOST_RATE,
  SCRUB,
  TRACK_QUERY,
  activeSlideAt,
  counterLabel,
  fitsIn,
  ghostPositions,
  pinLength,
  scrollForOffset,
  trackDistance,
  trackVelocity,
} from "./timeline-math";
import { createVelocitySmear } from "./velocity-smear";

/*
 * The timeline's motion. The server renders the vertical list (phones,
 * reduced motion, ?qa=freeze and no-JS visitors keep it); from tablet width
 * up, with the engine loaded, this island switches the stage to its track
 * layout (stage[data-mode="track"], read by the CSS), pins it through the
 * shared engine and scrubs the track sideways:
 *
 *   track      x 0 -> -(track - viewport), the pin <= 300svh, scrub 0.6
 *   ghost      the giant month words, at half the track's speed
 *   progress   the hairline under the HUD, scaleX 0 -> 1
 *   smear      from ScrollTrigger's velocity, through gsap.quickTo
 *   pills      the current month gets aria-current; a click glides there
 *
 * No scroll listeners: ScrollTrigger reports the scroll, the velocity and
 * every refresh. Keyboard focus landing on a project that is off to the
 * side brings it into view. Touch scrolling is the page's own: nothing here
 * sets touch-action or listens to touch events.
 */

export type TimelineStageProps = {
  className?: string;
  children: ReactNode;
};

export function TimelineStage({ className, children }: TimelineStageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const engine = useEngine();

  // The engine is null under reduced motion and ?qa=freeze, so those keep
  // the list; the media query keeps phones on it too.
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !engine) return;
    return whileTrackable(stage, engine);
  }, [engine]);

  return (
    <div ref={ref} className={className} data-timeline-stage="">
      {children}
    </div>
  );
}

/**
 * Mount the track while TRACK_QUERY matches and take it down when it stops
 * (or on teardown). A plain media query listener rather than
 * gsap.matchMedia: the track's own gsap.context must be the only thing that
 * reverts it.
 */
export function whileTrackable(stage: HTMLElement, engine: Engine): () => void {
  const query = window.matchMedia(TRACK_QUERY);
  let unmount: (() => void) | undefined;
  const sync = () => {
    if (query.matches && !unmount) {
      unmount = mountTrack(stage, engine);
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
 * Keep the track while it fits the stage. The fit is checked again after
 * every ScrollTrigger refresh (a resize, the fonts arriving, the intro
 * ending), so a shorter window drops back to the list instead of clipping
 * text, and a taller one pins again. The fit is read from layout (trackFits),
 * never from the drawn boxes, so a refresh that changes nothing changes
 * nothing, wherever the scroll is. Returns its teardown.
 */
export function mountTrack(stage: HTMLElement, engine: Engine): () => void {
  const refresh = () => {
    engine.ScrollTrigger.sort();
    engine.ScrollTrigger.refresh();
  };
  let undo = buildTrack(stage, engine);
  let busy = false;

  const recheck = () => {
    if (busy) return;
    busy = true;
    try {
      if (undo) {
        if (trackFits(stage)) return;
        undo();
        undo = undefined;
        refresh();
      } else {
        undo = buildTrack(stage, engine);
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

/** The element's left edge inside `ancestor`, along the offsetParent chain (px). */
function leftWithin(element: HTMLElement, ancestor: HTMLElement): number {
  let left = 0;
  let node: HTMLElement | null = element;
  while (node && node !== ancestor) {
    left += node.offsetLeft;
    node = node.offsetParent as HTMLElement | null;
  }
  return left;
}

/**
 * Does the track fit the window's free height, and have somewhere to go?
 * Read from layout at rest: offsetHeight and clientWidth do not include
 * transforms (the track leans while it moves), so the same window gives the
 * same answer on every refresh. The window's own padding is the room the HUD
 * and the pills take.
 */
function trackFits(stage: HTMLElement): boolean {
  const viewport = stage.querySelector<HTMLElement>("[data-timeline-viewport]");
  const track = stage.querySelector<HTMLElement>("[data-timeline-track]");
  if (!viewport || !track) return false;
  const style = getComputedStyle(viewport);
  const free =
    viewport.clientHeight -
    parseFloat(style.paddingTop) -
    parseFloat(style.paddingBottom);
  return (
    fitsIn(track.offsetHeight, free) &&
    trackDistance(track.offsetWidth, viewport.clientWidth) > 0
  );
}

/**
 * Switch the stage to its track layout and pin it. Everything the motion
 * creates (the timeline, its ScrollTrigger and pin spacer, the smear's
 * tweens) belongs to one gsap.context, which the returned function reverts,
 * clearing every inline style they wrote; it then undoes the rest (the
 * mode, the ghost words' left, the pills' state). Returns undefined, leaving
 * the stage as the list, when the track does not fit the window or has
 * nowhere to travel.
 */
export function buildTrack(
  stage: HTMLElement,
  { gsap, lenis }: Engine
): (() => void) | undefined {
  const one = (selector: string) => stage.querySelector<HTMLElement>(selector);
  const all = (selector: string) =>
    Array.from(stage.querySelectorAll<HTMLElement>(selector));
  const viewport = one("[data-timeline-viewport]");
  const track = one("[data-timeline-track]");
  const intro = one("[data-timeline-intro]");
  const ghost = one("[data-timeline-ghost]");
  const progress = one("[data-timeline-progress]");
  const counter = one("[data-timeline-counter]");
  const slides = all("[data-timeline-slide]");
  const ghostWords = all("[data-timeline-ghost-word]");
  const pills = all("[data-timeline-pill]");
  if (!viewport || !track || !intro || !ghost || !progress) return undefined;
  if (slides.length === 0) return undefined;

  stage.dataset.mode = "track";
  if (!trackFits(stage)) {
    delete stage.dataset.mode;
    return undefined;
  }
  const distance = () => trackDistance(track.offsetWidth, viewport.clientWidth);

  let disposed = false;
  // Measured at every refresh, read on every frame.
  let travel = 0;
  let width = 0;
  let starts: number[] = [];
  const startOf = (element: HTMLElement) =>
    leftWithin(element, track) - intro.offsetLeft;
  const measure = () => {
    travel = distance();
    width = viewport.clientWidth;
    starts = slides.map(startOf);
    const at = ghostPositions(
      starts,
      ghostWords.map((word) => word.offsetWidth)
    );
    ghostWords.forEach((word, i) => {
      word.style.left = `${at[i] ?? 0}px`;
    });
  };
  measure();

  let active = -2;
  const setActive = (next: number) => {
    if (next === active) return;
    active = next;
    pills.forEach((pill, i) => {
      if (i === next) pill.setAttribute("aria-current", "true");
      else pill.removeAttribute("aria-current");
    });
    if (counter) counter.textContent = counterLabel(next, slides.length);
  };

  let trigger: { start: number; end: number } | undefined;
  const context = gsap.context(() => {
    const smear = createVelocitySmear(gsap, {
      skew: track,
      red: all('[data-smear="red"]'),
      blue: all('[data-smear="blue"]'),
    });

    const timeline = gsap.timeline({
      defaults: { ease: "none", duration: 1 },
      onUpdate: () =>
        setActive(
          activeSlideAt(timeline.progress() * travel, starts, width, travel)
        ),
      scrollTrigger: {
        trigger: stage,
        pin: true,
        start: "top top",
        // the stage is 100svh tall: at most 300svh of scrolling
        end: () => `+=${pinLength(distance(), stage.offsetHeight)}`,
        scrub: SCRUB,
        invalidateOnRefresh: true,
        refreshPriority: refreshPriorityFor("timeline"),
        onRefresh: measure,
        onUpdate: (self) => {
          if (disposed) return;
          smear.update(
            trackVelocity(self.getVelocity(), travel, self.end - self.start)
          );
        },
        // leaving the pin either way: nothing is moving, so nothing smears
        onLeave: () => smear.rest(),
        onLeaveBack: () => smear.rest(),
      },
    });
    timeline
      .fromTo(track, { x: 0 }, { x: () => -distance() }, 0)
      .fromTo(ghost, { x: 0 }, { x: () => -distance() * GHOST_RATE }, 0)
      .fromTo(progress, { scaleX: 0 }, { scaleX: 1 }, 0);
    trigger = timeline.scrollTrigger;
  });

  /** Scroll the page so the track has travelled `offset` px. */
  const travelTo = (offset: number, immediate: boolean) => {
    if (disposed || !trigger) return;
    lenis.scrollTo(
      scrollForOffset(offset, travel, trigger.start, trigger.end),
      {
        immediate,
      }
    );
  };

  // A month pill glides to its month (the shell's anchor handling would
  // scroll to the slide's box, which the pin has moved sideways).
  const focused = new Set<HTMLElement>();
  const onClick = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const pill =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-timeline-pill]")
        : null;
    const index = pill ? pills.indexOf(pill) : -1;
    const slide = slides[index];
    if (!slide) return;
    event.preventDefault();
    travelTo(starts[index] ?? 0, false);
    const { pathname, search } = window.location;
    window.history.replaceState(
      window.history.state,
      "",
      `${pathname}${search}#${slide.id}`
    );
    if (!slide.hasAttribute("tabindex")) focused.add(slide);
    slide.setAttribute("tabindex", "-1");
    slide.focus({ preventScroll: true });
  };

  // Keyboard focus on a project that is off to the side: bring it to the
  // left edge, after the browser's own focus scroll (a frame later). The
  // window clips (overflow: clip) so it cannot be scrolled sideways, but the
  // reset keeps it true where `clip` is not supported.
  let frame = 0;
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !track.contains(target)) return;
    viewport.scrollLeft = 0;
    stage.scrollLeft = 0;
    if (slides.includes(target)) return; // a pill moved focus here
    const box = target.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    if (box.left >= view.left && box.right <= view.right) return;
    const offset = startOf(target);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      viewport.scrollLeft = 0;
      stage.scrollLeft = 0;
      travelTo(offset, true);
    });
  };

  stage.addEventListener("click", onClick);
  stage.addEventListener("focusin", onFocusIn);

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    stage.removeEventListener("click", onClick);
    stage.removeEventListener("focusin", onFocusIn);
    context.revert();
    delete stage.dataset.mode;
    ghostWords.forEach((word) => word.style.removeProperty("left"));
    pills.forEach((pill) => pill.removeAttribute("aria-current"));
    focused.forEach((slide) => slide.removeAttribute("tabindex"));
    if (counter) counter.textContent = counterLabel(-1, slides.length);
  };
}
