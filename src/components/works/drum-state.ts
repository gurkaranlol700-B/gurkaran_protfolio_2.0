/**
 * The drums' state outside the geometry, as pure functions: the home pin's
 * scroll segments, the `?i=` query on /work, and what aria-live says.
 */

import { HOME_SCENES } from "@/components/shell/scenes";

import type { DrumState } from "./drum-math";

/* --- home: the pinned ring -> drum ---------------------------------------- */

/**
 * The home pin is 50svh of ring then 50svh per drum step (6 x 50svh for
 * the six flagships): 3.5 screens. Segment 0 is the ring; segment s >= 1
 * shows flagship s - 1 on the drum.
 */
export const HOME_RING_SCREENS = 0.5;
export const HOME_STEP_SCREENS = 0.5;

export function homePinScreens(cards: number): number {
  return HOME_RING_SCREENS + HOME_STEP_SCREENS * cards;
}

/** Segments in the home pin: the ring, then one per card. */
export function homeSegments(cards: number): number {
  return 1 + cards;
}

/** The segment the pin's progress (0..1) is in. */
export function segmentAt(progress: number, cards: number): number {
  const segments = homeSegments(cards);
  if (!(progress > 0)) return 0;
  return Math.min(segments - 1, Math.floor(progress * segments));
}

/** What segment `segment` shows: the ring (fold 0) or a card on the drum. */
export function homeStateFor(segment: number): DrumState {
  return segment <= 0
    ? { fold: 0, rotation: 0 }
    : { fold: 1, rotation: segment - 1 };
}

/** The segment that shows card `index` on the drum. */
export function segmentForIndex(index: number): number {
  return index + 1;
}

/**
 * The scroll position at the middle of `segment` for a pin running from
 * `start` to `end` (px): the place to scroll to so that segment shows.
 */
export function segmentScroll(
  start: number,
  end: number,
  segment: number,
  cards: number
): number {
  const segments = homeSegments(cards);
  const s = Math.min(Math.max(segment, 0), segments - 1);
  return start + ((end - start) * (s + 0.5)) / segments;
}

/**
 * A ScrollTrigger refreshPriority that follows the home scenes' page order:
 * earlier scenes get higher numbers, so they refresh first and their pin
 * spacing is in place before the scenes below measure.
 */
export function refreshPriorityFor(id: string): number {
  const index = HOME_SCENES.findIndex((scene) => scene.id === id);
  if (index < 0) throw new Error(`"${id}" is not a home scene`);
  return HOME_SCENES.length - index;
}

/* --- /work: the ?i= query ------------------------------------------------- */

/** The query key for the archive drum's card (1-based, like the counter). */
export const INDEX_PARAM = "i";

/**
 * The card a `?i=` query asks for, 0-based, or null when it is missing or
 * not a whole number. Out-of-range numbers clamp to the first / last card.
 */
export function indexFromSearch(search: string, count: number): number | null {
  if (count <= 0) return null;
  const raw = new URLSearchParams(search).get(INDEX_PARAM);
  if (raw === null || !/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Math.min(count, Math.max(1, n)) - 1;
}

/** The query string with `?i=` set for card `index` (0-based); others kept. */
export function searchWithIndex(search: string, index: number): string {
  const params = new URLSearchParams(search);
  params.set(INDEX_PARAM, String(index + 1));
  return `?${params.toString()}`;
}

/* --- words ---------------------------------------------------------------- */

/** aria-live: "Project 3 of 7: Vaid Jewellers". */
export function announcement(
  index: number,
  count: number,
  title: string
): string {
  return `Project ${index + 1} of ${count}: ${title}`;
}

/** The counter: "07 / 17". */
export function counterLabel(index: number, count: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(index + 1)} / ${pad(count)}`;
}
