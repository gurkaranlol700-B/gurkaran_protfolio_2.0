import { isScrollStopped, type Engine } from "@/components/motion/engine";
import { refreshPriorityFor } from "@/components/shell/scenes";

import type { RibbonDriver } from "./ribbon-driver";
import {
  DRAG_SLOP_PX,
  PIN_LENGTH,
  PIN_QUERY,
  SCRUB,
  cardPose,
  cardTransform,
  dragScroll,
  indexAt,
  layoutFor,
  offsetForScroll,
  releaseIndex,
  scrollForIndex,
  type RibbonLayout,
} from "./ribbon-math";

/*
 * The pinned ribbon, without React: the pin and its scrub (GSAP, through the
 * one motion engine), the DOM cards placed on the cylinder, and the input
 * (scroll, drag, focus, click, arrow keys). RibbonStage mounts it while
 * PIN_QUERY matches (768px wide, 600px tall) and the engine runs;
 * everything it does is undone by the teardown it returns: the pin
 * spacer, every inline style it wrote (each item's
 * transform, the track's perspective) and every attribute.
 *
 * The parts are found by data attributes, so the markup stays server-only:
 *   [data-ribbon-band]   the band (the canvas sits in it; drags start on it)
 *   [data-ribbon-track]  the <ol> of cards
 *   [data-ribbon-item]   each <li> (its transform puts it on the cylinder)
 *   [data-ribbon-card]   each <a> (data-index; data-active on the centre one)
 */

export type RibbonParts = {
  stage: HTMLElement;
  band: HTMLElement;
  track: HTMLElement;
  items: HTMLElement[];
  cards: HTMLAnchorElement[];
};

export function findParts(stage: HTMLElement): RibbonParts | undefined {
  const band = stage.querySelector<HTMLElement>("[data-ribbon-band]");
  const track = stage.querySelector<HTMLElement>("[data-ribbon-track]");
  if (!band || !track) return undefined;
  const items = Array.from(
    track.querySelectorAll<HTMLElement>("[data-ribbon-item]")
  );
  const cards = Array.from(
    track.querySelectorAll<HTMLAnchorElement>("[data-ribbon-card]")
  );
  if (items.length === 0 || items.length !== cards.length) return undefined;
  return { stage, band, track, items, cards };
}

/** The band and card sizes, from layout (offsetWidth: no transform counts). */
export function measure({ band, items }: RibbonParts): RibbonLayout {
  return layoutFor({
    cardW: items[0].offsetWidth,
    cardH: items[0].offsetHeight,
    bandW: band.clientWidth,
    bandH: band.clientHeight,
  });
}

/** Put every DOM card on the cylinder for this offset, and mark the centre one. */
export function placeCards(
  { items, cards }: RibbonParts,
  offset: number,
  layout: RibbonLayout
): void {
  const active = indexAt(offset, items.length);
  items.forEach((item, i) => {
    item.style.transform = cardTransform(cardPose(i, offset, layout), layout);
  });
  cards.forEach((card, i) => card.toggleAttribute("data-active", i === active));
}

/** Take back everything placeCards and the pin wrote. */
export function clearCards({ items, cards, track }: RibbonParts): void {
  items.forEach((item) => item.style.removeProperty("transform"));
  cards.forEach((card) => card.removeAttribute("data-active"));
  track.style.removeProperty("perspective");
}

/**
 * Mount the pin while PIN_QUERY matches and take it down when it stops (or on
 * teardown). `onMode` hears each switch (React mounts the canvas on true).
 * A plain media query listener rather than gsap.matchMedia: the pin's own
 * gsap.context must be the only thing that reverts it.
 */
export function whilePinnable(
  stage: HTMLElement,
  engine: Engine,
  driver: RibbonDriver,
  onMode: (pinned: boolean) => void
): () => void {
  const query = window.matchMedia(PIN_QUERY);
  let unmount: (() => void) | undefined;
  const sync = () => {
    if (query.matches && !unmount) {
      unmount = mountPin(stage, engine, driver);
      if (unmount) onMode(true);
    } else if (!query.matches && unmount) {
      unmount();
      unmount = undefined;
      onMode(false);
      engine.ScrollTrigger.sort();
      engine.ScrollTrigger.refresh();
    }
  };
  sync();
  query.addEventListener("change", sync);
  return () => {
    query.removeEventListener("change", sync);
    if (unmount) {
      unmount();
      unmount = undefined;
      onMode(false);
    }
  };
}

/**
 * Build the pin, measure after every ScrollTrigger refresh (a resize, the
 * fonts, the intro ending) and refresh once now. Returns the teardown, or
 * undefined when the markup is incomplete (the row stays static).
 */
export function mountPin(
  stage: HTMLElement,
  engine: Engine,
  driver: RibbonDriver
): (() => void) | undefined {
  const parts = findParts(stage);
  if (!parts) return undefined;
  const undo = buildPin(parts, engine, driver);
  const remeasure = () => {
    const layout = measure(parts);
    parts.track.style.perspective = `${layout.distance}px`;
    driver.setLayout(layout);
  };
  engine.ScrollTrigger.addEventListener("refresh", remeasure);
  engine.ScrollTrigger.sort();
  engine.ScrollTrigger.refresh();
  return () => {
    engine.ScrollTrigger.removeEventListener("refresh", remeasure);
    undo();
  };
}

type PinTrigger = { start: number; end: number; isActive: boolean };

/**
 * Switch the stage to its pinned layout, scrub the offset 0 -> n-1 over
 * 200svh and keep the DOM cards on it. Returns the function that takes it
 * all back (its gsap.context: the timeline, its ScrollTrigger and pin
 * spacer; then the cards' inline styles and the attributes).
 */
export function buildPin(
  parts: RibbonParts,
  engine: Engine,
  driver: RibbonDriver
): () => void {
  const { stage, track, items } = parts;
  const { gsap } = engine;
  const n = items.length;

  // The row's pictures are lazy: on a phone it is screens down the page, and
  // eager covers there would queue ahead of the intro's shots on a slow
  // link. A pinned row loads them all now (section 12), still at low
  // priority; they go back to lazy with the pin.
  const lazy = Array.from(
    track.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')
  );
  lazy.forEach((img) => img.setAttribute("loading", "eager"));

  // measured in the pin layout (100svh stage, cards at --card-w)
  stage.dataset.mode = "pin";
  const first = measure(parts);
  track.style.perspective = `${first.distance}px`;
  driver.setLayout(first);

  const place = () => {
    if (driver.layout) placeCards(parts, driver.offset, driver.layout);
  };
  const unsubscribe = driver.subscribe(place);
  place();

  const proxy = { offset: 0 };
  let trigger: PinTrigger | undefined;
  const context = gsap.context(() => {
    const timeline = gsap.timeline({
      defaults: { ease: "none" },
      onUpdate: () => driver.setOffset(proxy.offset),
      scrollTrigger: {
        trigger: stage,
        pin: true,
        start: "top top",
        // the stage is 100svh tall, so this is 200svh
        end: () => `+=${stage.offsetHeight * PIN_LENGTH}`,
        scrub: SCRUB,
        invalidateOnRefresh: true,
        refreshPriority: refreshPriorityFor("work"),
        onToggle: (self: { isActive: boolean }) =>
          driver.setPinned(self.isActive),
        onRefresh: (self: { isActive: boolean }) =>
          driver.setPinned(self.isActive),
      },
    });
    timeline.fromTo(
      proxy,
      { offset: 0 },
      { offset: Math.max(0, n - 1), duration: 1 }
    );
    trigger = timeline.scrollTrigger as PinTrigger | undefined;
  });

  const unbind = bindInput(parts, engine, driver, () => trigger);

  return () => {
    unbind();
    unsubscribe();
    context.revert();
    clearCards(parts);
    lazy.forEach((img) => img.setAttribute("loading", "lazy"));
    delete stage.dataset.mode;
    driver.reset();
  };
}

/** A pointer press on the band, until it ends. */
type Press = {
  id: number;
  x0: number;
  y0: number;
  scroll0: number;
  dragging: boolean;
  /** The last two pointer samples, for the release velocity. */
  last: { x: number; t: number };
  prev: { x: number; t: number };
};

/** How long after a pointer press a focus counts as that press's. */
const POINTER_FOCUS_MS = 500;

/**
 * The pinned ribbon's input. Scrolling is the engine's; on top of it:
 *
 * - drag: a sideways press on the band scrolls the pin (a card per pitch)
 *   and lets go at the nearest card, a flick carrying one further. Touch
 *   keeps native vertical panning (touch-action: pan-y), so a finger is
 *   never trapped; only a sideways move becomes a drag.
 * - focus: Tab onto a card glides it to the centre (a pointer press does
 *   not: its click decides). Nor does the browser giving focus back to the
 *   card that had it when the window (or the page) lost focus: coming back
 *   to the tab, screens past the pin, must not scroll the page back up.
 * - click: the centre card opens its page (a real link); a neighbour glides
 *   to the centre instead. Keyboard Enter, modified and middle clicks always
 *   follow the link. A click that ended a drag is swallowed.
 * - arrow keys: left / right move focus to the previous / next card.
 */
export function bindInput(
  { band, track, cards }: RibbonParts,
  { lenis }: Engine,
  driver: RibbonDriver,
  getTrigger: () => PinTrigger | undefined
): () => void {
  const n = cards.length;
  let press: Press | null = null;
  let swallowClick = false;
  let pointerAt = -Infinity;
  // The element that held focus when the window lost it (another tab, app or
  // dialog) or the page was hidden. The browser focuses it again on the way
  // back; that focus is a restore, not a move, so it does not glide. The
  // next focus in the track, or any key press, forgets it (a key's focus is
  // the visitor's own). A pointer press does not: a click that brings the
  // window back may arrive before the restore, and a pointer's focus never
  // glides anyway.
  let restoring: Element | null = null;

  const remember = () => {
    restoring = document.activeElement;
  };
  const onWindowBlur = (event: FocusEvent) => {
    // an element's blur does not bubble, but be sure it is the window's
    if (!(event.target instanceof Element)) remember();
  };
  const forget = () => {
    restoring = null;
  };

  const indexOf = (target: EventTarget | null): number => {
    if (!(target instanceof Element)) return -1;
    const card = target.closest<HTMLAnchorElement>("[data-ribbon-card]");
    return card ? cards.indexOf(card) : -1;
  };

  const glideTo = (i: number) => {
    const trigger = getTrigger();
    if (!trigger || isScrollStopped()) return;
    lenis.scrollTo(scrollForIndex(i, n, trigger.start, trigger.end));
  };

  const onPointerDown = (event: PointerEvent) => {
    pointerAt = event.timeStamp;
    swallowClick = false;
    if (press || (event.pointerType === "mouse" && event.button !== 0)) return;
    const sample = { x: event.clientX, t: event.timeStamp };
    press = {
      id: event.pointerId,
      x0: event.clientX,
      y0: event.clientY,
      scroll0: window.scrollY,
      dragging: false,
      last: sample,
      prev: sample,
    };
  };

  const onPointerMove = (event: PointerEvent) => {
    const held = press;
    const trigger = getTrigger();
    const layout = driver.layout;
    if (!held || held.id !== event.pointerId || !trigger || !layout) return;
    const dx = event.clientX - held.x0;
    const dy = event.clientY - held.y0;
    if (!held.dragging) {
      // a mostly vertical move is the page's (touch pans natively)
      if (Math.abs(dx) < DRAG_SLOP_PX || Math.abs(dx) <= Math.abs(dy)) return;
      if (isScrollStopped()) return;
      held.dragging = true;
      band.setPointerCapture?.(event.pointerId);
      band.dataset.dragging = "";
    }
    held.prev = held.last;
    held.last = { x: event.clientX, t: event.timeStamp };
    const target = Math.min(
      trigger.end,
      Math.max(
        trigger.start,
        held.scroll0 +
          dragScroll(dx, layout.pitch, n, trigger.start, trigger.end)
      )
    );
    lenis.scrollTo(target, { immediate: true });
  };

  const onPointerEnd = (event: PointerEvent) => {
    const held = press;
    if (!held || held.id !== event.pointerId) return;
    press = null;
    if (!held.dragging) return;
    delete band.dataset.dragging;
    if (band.hasPointerCapture?.(event.pointerId)) {
      band.releasePointerCapture(event.pointerId);
    }
    swallowClick = event.type === "pointerup";
    const trigger = getTrigger();
    const layout = driver.layout;
    if (!trigger || !layout) return;
    // the release velocity, in cards per second (a drag left moves on)
    const dt = (held.last.t - held.prev.t) / 1000;
    const vx = dt > 0 ? (held.last.x - held.prev.x) / dt : 0;
    const offset = offsetForScroll(
      window.scrollY,
      n,
      trigger.start,
      trigger.end
    );
    glideTo(releaseIndex(offset, -vx / layout.pitch, n));
  };

  const onClick = (event: MouseEvent) => {
    if (swallowClick) {
      swallowClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const i = indexOf(event.target);
    if (i < 0) return;
    // keyboard activation (detail 0), new tabs and windows: the link's own
    if (
      event.detail === 0 ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (i === indexAt(driver.offset, n)) return;
    event.preventDefault();
    glideTo(i);
  };

  const onFocusIn = (event: FocusEvent) => {
    const restored = restoring !== null && event.target === restoring;
    restoring = null;
    if (restored) return;
    const i = indexOf(event.target);
    if (i < 0) return;
    if (event.timeStamp - pointerAt < POINTER_FOCUS_MS) return;
    glideTo(i);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const i = indexOf(event.target);
    if (i < 0) return;
    const next = i + (event.key === "ArrowRight" ? 1 : -1);
    if (next < 0 || next >= n) return;
    event.preventDefault();
    cards[next].focus();
  };

  // links and images must not start a native drag
  const onDragStart = (event: DragEvent) => event.preventDefault();

  band.addEventListener("pointerdown", onPointerDown);
  band.addEventListener("pointermove", onPointerMove);
  band.addEventListener("pointerup", onPointerEnd);
  band.addEventListener("pointercancel", onPointerEnd);
  band.addEventListener("dragstart", onDragStart);
  // on the band, in the capture phase: a drag's click lands on the band
  // (it held the pointer), a plain click on a card passes through it
  band.addEventListener("click", onClick, true);
  track.addEventListener("focusin", onFocusIn);
  track.addEventListener("keydown", onKeyDown);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("pagehide", remember);
  // capture: seen before any focus the key causes (Tab, the arrows)
  window.addEventListener("keydown", forget, true);

  return () => {
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("pagehide", remember);
    window.removeEventListener("keydown", forget, true);
    band.removeEventListener("pointerdown", onPointerDown);
    band.removeEventListener("pointermove", onPointerMove);
    band.removeEventListener("pointerup", onPointerEnd);
    band.removeEventListener("pointercancel", onPointerEnd);
    band.removeEventListener("dragstart", onDragStart);
    band.removeEventListener("click", onClick, true);
    track.removeEventListener("focusin", onFocusIn);
    track.removeEventListener("keydown", onKeyDown);
    delete band.dataset.dragging;
  };
}
