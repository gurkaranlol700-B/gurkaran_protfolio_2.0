/**
 * The timeline's motion as plain numbers (no DOM, no GSAP), so the maths can
 * be tested. Master plan section 7, rows "Timeline" and "Velocity smear":
 *
 *   track   pinned, x 0 -> -(track - viewport), scrub 0.6
 *   ghost   the giant month words drift at 0.5x the track
 *   smear   from ScrollTrigger's velocity: skewX <= +-6deg, and two
 *           aria-hidden red / blue copies of the big words offset <= +-3px
 *           by transform (never text-shadow, which repaints giant type),
 *           eased by gsap.quickTo over 0.3s and decaying to rest
 *
 * The pin is at most 300svh (the page's pin budget), however long the track.
 */

import { HOME_SCENES } from "@/components/shell/scenes";

/** Pin only from tablet width up; phones keep the vertical list (section 11). */
export const TRACK_QUERY = "(min-width: 768px)";

/** ScrollTrigger scrub smoothing, in seconds. */
export const SCRUB = 0.6;

/** The pin's longest length, in screens (svh): the timeline's pin budget. */
export const MAX_PIN_SCREENS = 3;

/** How fast the ghost words drift, as a share of the track's speed. */
export const GHOST_RATE = 0.5;

/** The smallest gap between two ghost words, in px. */
export const GHOST_GAP = 48;

/** A slide is the current one once its left edge passes this share of the viewport. */
export const ACTIVE_LINE = 0.4;

/** The smear's limits: skewX in degrees, the colour copies' offset in px. */
export const MAX_SKEW_DEG = 6;
export const MAX_OFFSET_PX = 3;

/** Track speed (px/s) at which the smear is at its fullest. */
export const SMEAR_FULL_SPEED = 3000;

/** quickTo's easing time towards each new smear value, in seconds. */
export const SMEAR_EASE_S = 0.3;

/** With no scroll updates for this long, the smear eases back to rest (s). */
export const SMEAR_IDLE_S = 0.12;

const clamp = (n: number, min: number, max: number) =>
  n <= min ? min : n >= max ? max : n;

/** Rounded to 3 decimals, so styles stay short and tests stay exact. */
const round = (n: number) => Math.round(n * 1000) / 1000 || 0;

/** How far the track travels: its width past the viewport's, never negative. */
export function trackDistance(trackWidth: number, viewportWidth: number) {
  const distance = trackWidth - viewportWidth;
  return Number.isFinite(distance) && distance > 0 ? distance : 0;
}

/**
 * The pin's scroll length in px: one scrolled px per px of travel, capped at
 * MAX_PIN_SCREENS screens (a long track then moves faster than the scroll).
 */
export function pinLength(distance: number, screenHeight: number): number {
  if (!(distance > 0) || !(screenHeight > 0)) return 0;
  return Math.min(distance, MAX_PIN_SCREENS * screenHeight);
}

/** The track's speed (px/s) for a scroll speed, given how the pin maps scroll to travel. */
export function trackVelocity(
  scrollVelocity: number,
  distance: number,
  length: number
): number {
  if (!Number.isFinite(scrollVelocity) || !(length > 0) || !(distance > 0))
    return 0;
  return (scrollVelocity * distance) / length;
}

/** The smear's strength (-1..1) at this track speed; 0 at rest. */
export function smearAt(velocity: number): number {
  if (!Number.isFinite(velocity)) return 0;
  return round(clamp(velocity / SMEAR_FULL_SPEED, -1, 1));
}

export type SmearFrame = {
  /** The track's skewX, in degrees. */
  skew: number;
  /** The red copy's x offset, in px (it trails the motion). */
  red: number;
  /** The blue copy's x offset, in px (it leads). */
  blue: number;
  /** Both copies' opacity: none at rest. */
  opacity: number;
};

/**
 * What the smear draws at a strength. Scrolling down moves the track left:
 * the type leans into the motion, red trails to the right, blue leads.
 */
export function smearFrame(strength: number): SmearFrame {
  const s = Number.isFinite(strength) ? clamp(strength, -1, 1) : 0;
  return {
    skew: round(s * MAX_SKEW_DEG),
    red: round(s * MAX_OFFSET_PX),
    blue: round(-s * MAX_OFFSET_PX),
    opacity: round(Math.abs(s)),
  };
}

/**
 * The current slide at this track offset (how far it has travelled, px):
 * the last one whose left edge has passed ACTIVE_LINE of the viewport, and
 * the last slide at the end of the travel. -1 before the first one arrives.
 * `starts` are the slides' left edges along the track, ascending.
 */
export function activeSlideAt(
  offset: number,
  starts: readonly number[],
  viewportWidth: number,
  distance: number
): number {
  if (starts.length === 0) return -1;
  if (distance > 0 && offset >= distance - 1) return starts.length - 1;
  const line = offset + viewportWidth * ACTIVE_LINE;
  let active = -1;
  starts.forEach((start, i) => {
    if (start <= line) active = i;
  });
  return active;
}

/**
 * The page scroll position that brings the track to `offset` px of travel,
 * for a pin from `start` to `end` (px). Clamped to the pin.
 */
export function scrollForOffset(
  offset: number,
  distance: number,
  start: number,
  end: number
): number {
  if (!(distance > 0) || !Number.isFinite(offset)) return start;
  return start + clamp(offset / distance, 0, 1) * (end - start);
}

/**
 * Where each ghost word sits along the ghost layer (px): at GHOST_RATE of its
 * slide's left edge, so it lines up behind that slide when the slide arrives,
 * but never closer than `gap` after the word before it.
 */
export function ghostPositions(
  starts: readonly number[],
  widths: readonly number[],
  gap = GHOST_GAP
): number[] {
  const out: number[] = [];
  starts.forEach((start, i) => {
    const aligned = start * GHOST_RATE;
    const previous =
      i > 0 ? out[i - 1] + (widths[i - 1] ?? 0) + gap : -Infinity;
    out.push(round(Math.max(aligned, previous)));
  });
  return out;
}

/** `"02 / 05"`: the current slide (1-based; 00 before the first) of the total. */
export function counterLabel(active: number, total: number): string {
  const pad = (n: number) => String(Math.max(0, n)).padStart(2, "0");
  return `${pad(active + 1)} / ${pad(total)}`;
}

/**
 * A ScrollTrigger refreshPriority that follows the page order of the home
 * scenes: earlier scenes get higher numbers, so they are refreshed first and
 * their pin spacing is in place before the scenes below measure.
 */
export function refreshPriorityFor(id: string): number {
  const index = HOME_SCENES.findIndex((scene) => scene.id === id);
  if (index < 0) throw new Error(`"${id}" is not a home scene`);
  return HOME_SCENES.length - index;
}

/** Does content this tall fit the box it is laid out in (1px of rounding)? */
export function fitsIn(contentHeight: number, boxHeight: number): boolean {
  return contentHeight <= boxHeight + 1;
}
