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
 * Two additions so the small card frames the whole robot, as the reel's
 * small card shows its whole figure:
 *
 *   picture   scale pictureStartScale(vw, vh) -> 1 (about 0.45 -> 1), so the
 *             robot, head to feet, fits the small card and grows with it
 *   scrim     opacity 0 -> 1 over the second half of the grow, so it never
 *             darkens the small card
 *
 * The card finishes growing at GROW_END of the pin; the rest holds the full
 * panel so its content can be read before the scene scrolls away.
 */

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

/** The scrim starts fading in at this grow progress (and is in by 1). */
export const SCRIM_FROM = 0.5;

/**
 * The robot's box in robot_hero.png (1920x1080), glow included, as shares of
 * the image (measured: pixels brighter than luma 70).
 */
export const ROBOT_BOX = { x0: 0.41, x1: 0.603, y0: 0.14, y1: 0.856 };
/** The card image's aspect ratio (16:9). */
export const IMAGE_ASPECT = 16 / 9;
/** The share of the small card the robot may fill: a margin all round. */
export const ROBOT_FILL = 0.9;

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

/** Does content this tall fit the box it is laid out in (1px of rounding)? */
export function fitsIn(contentHeight: number, boxHeight: number): boolean {
  return contentHeight <= boxHeight + 1;
}

/**
 * A resolved grid-template-rows value ("467.5px 27.5px", line names allowed)
 * as px sizes. Empty when it is not resolved to px (not a grid, no layout).
 */
export function trackSizes(value: string): number[] {
  const tokens = value
    .replace(/\[[^\]]*\]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const sizes = tokens.map((token) =>
    token.endsWith("px") ? Number(token.slice(0, -2)) : NaN
  );
  return sizes.length > 0 && sizes.every(Number.isFinite) ? sizes : [];
}

/** The computed style fitsAtRest reads (a CSSStyleDeclaration has it all). */
export type FitStyle = Pick<
  CSSStyleDeclaration,
  | "gridTemplateRows"
  | "rowGap"
  | "height"
  | "boxSizing"
  | "paddingTop"
  | "paddingBottom"
  | "borderTopWidth"
  | "borderBottomWidth"
>;

const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * Does the pinned content fit its box at rest? Read from layout alone: the
 * used sizes of its grid rows plus the gaps between them, against the box's
 * content height. The rows are `1fr auto` (`1fr auto auto` below 1100px):
 * while the content fits, the 1fr row takes up the slack and the rows add up
 * to the box exactly; once it does not, that row stops at its content and
 * the sum is larger. Layout never includes a transform, so the lines' 20px
 * rise (set, in flight or done) cannot change the answer, and the same
 * window always gets the same one. scrollHeight does include transforms,
 * which is why it is not used. False when the rows are not resolved: what
 * cannot be measured is not pinned (the static card is the safe layout).
 */
export function fitsAtRest(style: FitStyle): boolean {
  const rows = trackSizes(style.gridTemplateRows);
  const height = Number.parseFloat(style.height);
  if (rows.length === 0 || !Number.isFinite(height)) return false;
  const need =
    rows.reduce((sum, row) => sum + row, 0) +
    px(style.rowGap) * (rows.length - 1);
  const box =
    style.boxSizing === "border-box"
      ? height -
        px(style.paddingTop) -
        px(style.paddingBottom) -
        px(style.borderTopWidth) -
        px(style.borderBottomWidth)
      : height;
  return fitsIn(need, box);
}

/** The scrim's opacity at this grow progress: 0 until SCRIM_FROM, then up to 1. */
export function scrimAt(grow: number): number {
  return round(clamp01((grow - SCRIM_FROM) / (1 - SCRIM_FROM)));
}

/**
 * The card picture's scale at the start of the grow. The picture covers the
 * whole vw x vh stage (object-fit: cover, centred) and scales about the
 * stage's centre; the small card is the centre CARD_FROM window. The scale is
 * the largest at which the robot's box fits that window (with ROBOT_FILL's
 * margin), but never so small that the picture stops covering the window,
 * and never above 1.
 */
export function pictureStartScale(vw: number, vh: number): number {
  if (!(vw > 0) || !(vh > 0)) return 1;
  const wide = vw / vh > IMAGE_ASPECT;
  const w = wide ? vw : vh * IMAGE_ASPECT;
  const h = wide ? vw / IMAGE_ASPECT : vh;
  const halfX = (0.5 - CARD_FROM.x / 100) * vw;
  const halfY = (0.5 - CARD_FROM.y / 100) * vh;
  const robotX = Math.max(0.5 - ROBOT_BOX.x0, ROBOT_BOX.x1 - 0.5) * w;
  const robotY = Math.max(0.5 - ROBOT_BOX.y0, ROBOT_BOX.y1 - 0.5) * h;
  const fit = Math.min(
    (halfX * ROBOT_FILL) / robotX,
    (halfY * ROBOT_FILL) / robotY
  );
  const cover = Math.max((2 * halfX) / w, (2 * halfY) / h);
  return round(Math.min(1, Math.max(fit, cover)));
}

/** The card picture's scale at this grow progress. */
export function pictureScaleAt(grow: number, vw: number, vh: number): number {
  return round(lerp(pictureStartScale(vw, vh), 1, clamp01(grow)));
}
