"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { refreshAll, useEngine, type Engine } from "@/components/motion/engine";

import {
  GHOST_RATE,
  SCRUB,
  TRACK_QUERY,
  activeSlideAt,
  counterLabel,
  fitsIn,
  ghostPositions,
  pinLength,
  refreshPriorityFor,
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
 * side brings it into view.
 */

export type TimelineStageProps = {
  className?: string;
  children: ReactNode;
};

export function TimelineStage({ className, children }: TimelineStageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const engine = useEngine();

  // The engine is null under reduced motion and ?qa=freeze, so those keep
  // the list; gsap.matchMedia keeps phones on it too.
  useEffect(() => {
    const stage = ref.current;
    if (!stage || !engine) return;
    const media = engine.gsap.matchMedia();
    media.add(TRACK_QUERY, () => buildTrack(stage, engine));
    return () => media.revert();
  }, [engine]);

  return (
    <div ref={ref} className={className} data-timeline-stage="">
      {children}
    </div>
  );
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
 * Switch the stage to its track layout and pin it. Runs inside a
 * gsap.matchMedia context, which reverts the timeline, its ScrollTrigger
 * (and pin spacer), the smear's tweens and their inline styles when the
 * query stops matching; the returned function undoes the rest. When the
 * track would not fit the screen's height (a very short window), or has
 * nowhere to travel, the stage keeps the list instead.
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
  const distance = () => trackDistance(track.offsetWidth, viewport.clientWidth);
  if (!fitsIn(track.offsetHeight, viewport.clientHeight) || distance() <= 0) {
    delete stage.dataset.mode;
    return undefined;
  }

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

  const smear = createVelocitySmear(gsap, {
    skew: track,
    red: all('[data-smear="red"]'),
    blue: all('[data-smear="blue"]'),
  });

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
      onUpdate: (self) =>
        smear.update(
          trackVelocity(self.getVelocity(), travel, self.end - self.start)
        ),
    },
  });
  timeline
    .fromTo(track, { x: 0 }, { x: () => -distance() }, 0)
    .fromTo(ghost, { x: 0 }, { x: () => -distance() * GHOST_RATE }, 0)
    .fromTo(progress, { scaleX: 0 }, { scaleX: 1 }, 0);

  /** Scroll the page so the track has travelled `offset` px. */
  const travelTo = (offset: number, immediate: boolean) => {
    const trigger = timeline.scrollTrigger;
    if (!trigger) return;
    lenis.scrollTo(
      scrollForOffset(offset, travel, trigger.start, trigger.end),
      { immediate }
    );
  };

  // A month pill glides to its month (the shell's anchor handling would
  // scroll to the slide's box, which the pin has moved sideways).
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
    slide.setAttribute("tabindex", "-1");
    slide.focus({ preventScroll: true });
  };

  // Keyboard focus on a project that is off to the side: bring it to the
  // left edge (after the browser's own focus scroll, a frame later).
  let frame = 0;
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !track.contains(target)) return;
    if (slides.includes(target)) return; // a pill moved focus here
    const box = target.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    if (box.left >= view.left && box.right <= view.right) return;
    const offset = startOf(target);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => travelTo(offset, true));
  };

  stage.addEventListener("click", onClick);
  stage.addEventListener("focusin", onFocusIn);
  refreshAll();

  return () => {
    cancelAnimationFrame(frame);
    stage.removeEventListener("click", onClick);
    stage.removeEventListener("focusin", onFocusIn);
    delete stage.dataset.mode;
    ghostWords.forEach((word) => word.style.removeProperty("left"));
    pills.forEach((pill) => pill.removeAttribute("aria-current"));
    if (counter) counter.textContent = counterLabel(-1, slides.length);
  };
}
