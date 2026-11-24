/**
 * The About scene's motion as plain numbers (no DOM, no GSAP), so the maths
 * can be tested. Master plan section 7, rows "About card grow" and "About
 * content":
 *
 *   pin 150svh, scrub 0.5
 *   card      clip-path inset(32% 38% round 16px) -> inset(3% 3% round 24px)
 *   words     ABOUT x -> -40vw, STUDIO x -> +40vw
 *   backdrop  brightness 0.5 -> 0.15 (drawn as a night shade over it,
 *             opacity 0.5 -> 0.85: opacity stays on the compositor, a filter
 *             would repaint the whole image every frame)
 *   content   once the card is >= 90% grown, its lines rise 20px -> 0 with a
 *             60ms stagger (a CSS transition the threshold switches on)
 *
 * The card finishes growing at GROW_END of the pin; the rest holds the full
 * panel so its content can be read before the scene scrolls away.
 */

import { HOME_SCENES } from "@/components/shell/scenes";

/** Pin only from tablet width up; phones get the static card (section 11). */
export const PIN_QUERY = "(min-width: 768px)";

/** The pin's length as a multiple of the stage's height (100svh): 150svh. */
export const PIN_LENGTH = 1.5;

/** ScrollTrigger scrub smoothing, in seconds. */
export const SCRUB = 0.5;

/** The share of the pin spent growing the card. */
export const GROW_END = 0.7;

/** Grow progress at which the content comes in (and goes out again). */
export const CONTENT_AT = 0.9;

/** How far each word travels, in vw (ABOUT left, STUDIO right). */
export const WORD_SHIFT_VW = 40;

/** A clip-path inset: vertical and horizontal in %, the corner radius in px. */
export type Inset = { y: number; x: number; r: number };

export const CARD_FROM: Inset = { y: 32, x: 38, r: 16 };
export const CARD_TO: Inset = { y: 3, x: 3, r: 24 };

/** Shade opacity over the backdrop: 1 - brightness. */
export const SHADE_FROM = 0.5;
export const SHADE_TO = 0.85;

/** The content's stagger and its rise, for the CSS that plays them. */
export const LINE_STAGGER_MS = 60;
export const LINE_RISE_PX = 20;

const clamp01 = (n: number) => (n <= 0 ? 0 : n >= 1 ? 1 : n);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Rounded to 3 decimals, so CSS strings stay short and tests stay exact. */
const round = (n: number) => Math.round(n * 1000) / 1000;

/** How far the card has grown (0..1) at this pin progress (0..1). */
export function growAt(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return clamp01(progress / GROW_END);
}

/** The card's clip inset at this grow progress. */
export function insetAt(grow: number): Inset {
  const t = clamp01(grow);
  return {
    y: round(lerp(CARD_FROM.y, CARD_TO.y, t)),
    x: round(lerp(CARD_FROM.x, CARD_TO.x, t)),
    r: round(lerp(CARD_FROM.r, CARD_TO.r, t)),
  };
}

/** `inset(y% x% round rpx)`: the CSS clip-path for an inset. */
export function clipPathOf({ y, x, r }: Inset): string {
  return `inset(${y}% ${x}% round ${r}px)`;
}

/** Each word's horizontal shift in px at this grow progress (left word: negative). */
export function wordShiftAt(grow: number, viewportWidth: number): number {
  return round((clamp01(grow) * WORD_SHIFT_VW * viewportWidth) / 100);
}

/** The backdrop shade's opacity at this grow progress. */
export function shadeAt(grow: number): number {
  return round(lerp(SHADE_FROM, SHADE_TO, clamp01(grow)));
}

/** Is the content showing at this grow progress? */
export function contentShownAt(grow: number): boolean {
  return grow >= CONTENT_AT;
}

/**
 * The pin progress at which the content is fully in: where the card stops
 * growing. Keyboard focus landing in hidden content scrolls here.
 */
export const CONTENT_SCROLL_AT = GROW_END;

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
