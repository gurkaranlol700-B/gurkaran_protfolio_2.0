/**
 * The Selected-work ribbon as plain numbers (no DOM, no GSAP, no three.js),
 * so the maths can be tested. Master plan section 7 ("Ribbon" row), section
 * 11 (responsive) and section 12 ("Ribbon WebGL"):
 *
 *   pin       200svh from 768px wide (and 600px tall), scrub 0.8; the
 *             offset runs 0 -> N-1
 *   bend      a cylinder wrap on world x: a = wx / R, x = R sin a,
 *             z = R (cos a - 1); about 48 width segments (24 on a tablet)
 *   RGB       three texture samples, offset by a clamped uVel that follows
 *             the offset's velocity
 *   phones    no WebGL: a CSS scroll-snap row (rotateY +-18deg, CSS only)
 *
 * Units are CSS pixels throughout. The camera sits `distance` px in front of
 * the band's centre with a field of view that maps z = 0 to the screen 1:1,
 * which is exactly what CSS `perspective: <distance>px` does. So the WebGL
 * cards and the DOM cards (the `<a>` links, the baseline before the textures
 * load) share one projection, and a card's link sits where it is drawn.
 */

/**
 * The pin, the WebGL and the DOM ribbon run from tablet width up (section
 * 11), in a window tall enough for a readable card under the heading and
 * over the caption (the card's height is what 100svh leaves): from 600px a
 * card is at least 320 x 200. A shorter window (a phone on its side, a
 * squat browser) keeps the static row, the phones' layout.
 */
export const PIN_MIN_WIDTH_PX = 768;
export const PIN_MIN_HEIGHT_PX = 600;
export const PIN_QUERY = `(min-width: ${PIN_MIN_WIDTH_PX}px) and (min-height: ${PIN_MIN_HEIGHT_PX}px)`;

/** The pin's length as a multiple of the stage's height (100svh): 200svh. */
export const PIN_LENGTH = 2;

/** ScrollTrigger scrub smoothing, in seconds (section 7, "Ribbon" row). */
export const SCRUB = 0.8;

/** Width segments per card: a desktop band, and a tablet's (section 11). */
export const SEGMENTS_DESKTOP = 48;
export const SEGMENTS_TABLET = 24;
/** A band at least this wide is a desktop (section 11's columns). */
export const DESKTOP_MIN_PX = 1280;

/** The gap between two cards, as a share of a card's width. */
export const GAP_RATIO = 0.08;
/** The cylinder's radius, as a multiple of the band's width. */
export const RADIUS_K = 1.3;
/** The camera's (and the CSS perspective's) distance, per band width. */
export const DISTANCE_K = 1;

/** The largest texture edge, px (section 12). */
export const MAX_TEXTURE_PX = 1280;
/** The cards' corner radius, px: --radius-md, as the DOM cards. */
export const CORNER_PX = 16;

/** uVel per card-per-second of offset velocity, and its clamp (UV units). */
export const VEL_GAIN = 0.004;
export const VEL_MAX = 0.012;
/** How fast uVel eases toward its target, per second (exponential decay). */
export const VEL_DAMPING = 9;
/** Below this, uVel is treated as settled (no more frames are asked for). */
export const VEL_EPSILON = 1e-4;

/** A drag release carries the offset this long at its velocity, s. */
export const FLICK_S = 0.18;
/** A pointer must travel this far, px, before a press becomes a drag. */
export const DRAG_SLOP_PX = 8;

const clamp = (n: number, lo: number, hi: number) =>
  n <= lo ? lo : n >= hi ? hi : n;
const clamp01 = (n: number) => clamp(n, 0, 1);
/** Rounded to 3 decimals, so CSS strings stay short and tests stay exact. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/* --- offset, index and scroll --------------------------------------------- */

/** The ribbon's offset (0 .. n-1, in cards) at this pin progress (0 .. 1). */
export function offsetAt(progress: number, n: number): number {
  if (!Number.isFinite(progress) || n < 2) return 0;
  return clamp01(progress) * (n - 1);
}

/** The card nearest the centre at this offset. */
export function indexAt(offset: number, n: number): number {
  if (!Number.isFinite(offset) || n < 1) return 0;
  return clamp(Math.round(offset), 0, n - 1);
}

/** The pin progress that puts card i at the centre. */
export function progressForIndex(i: number, n: number): number {
  if (n < 2) return 0;
  return clamp(i, 0, n - 1) / (n - 1);
}

/** The scroll position (px) that puts card i at the centre of a pin. */
export function scrollForIndex(
  i: number,
  n: number,
  start: number,
  end: number
): number {
  return start + (end - start) * progressForIndex(i, n);
}

/** The offset a scroll position (px) gives, inside a pin from start to end. */
export function offsetForScroll(
  y: number,
  n: number,
  start: number,
  end: number
): number {
  if (!(end > start)) return 0;
  return offsetAt((y - start) / (end - start), n);
}

/**
 * The scroll distance (px) a horizontal drag of dx px asks for: dragging a
 * card's pitch to the left brings the next card to the centre.
 */
export function dragScroll(
  dx: number,
  pitch: number,
  n: number,
  start: number,
  end: number
): number {
  if (!(pitch > 0) || n < 2 || !(end > start)) return 0;
  return ((-dx / pitch) * (end - start)) / (n - 1);
}

/**
 * The card a drag lets go at: where the offset is heading at its release
 * velocity (cards per second), at most one card past the nearest.
 */
export function releaseIndex(
  offset: number,
  velocity: number,
  n: number
): number {
  const near = indexAt(offset, n);
  const carried = indexAt(
    offset + (Number.isFinite(velocity) ? velocity : 0) * FLICK_S,
    n
  );
  return clamp(carried, near - 1, near + 1);
}

/* --- layout --------------------------------------------------------------- */

export type BandSize = {
  /** One card's box, px (all cards share it). */
  cardW: number;
  cardH: number;
  /** The band (the canvas and the DOM track), px. */
  bandW: number;
  bandH: number;
};

export type RibbonLayout = BandSize & {
  /** Card centre to card centre on the flat ribbon, px. */
  pitch: number;
  /** The cylinder's radius, px. */
  radius: number;
  /** The camera's distance from the band, px (= CSS perspective). */
  distance: number;
  /** The camera's vertical field of view, degrees (z = 0 drawn 1:1). */
  fov: number;
  /** Width segments per card. */
  segments: number;
};

/** The vertical field of view (degrees) that draws z = 0 at 1 px per unit. */
export function fovFor(bandH: number, distance: number): number {
  if (!(bandH > 0) || !(distance > 0)) return 30;
  return (2 * Math.atan(bandH / 2 / distance) * 180) / Math.PI;
}

/** Width segments for a band this wide: fewer on a tablet. */
export function segmentsFor(bandW: number): number {
  return bandW >= DESKTOP_MIN_PX ? SEGMENTS_DESKTOP : SEGMENTS_TABLET;
}

/** Everything the DOM and the WebGL ribbon draw from, for this band. */
export function layoutFor(size: BandSize): RibbonLayout {
  const bandW = Math.max(1, size.bandW);
  const distance = round3(bandW * DISTANCE_K);
  return {
    ...size,
    pitch: round3(size.cardW * (1 + GAP_RATIO)),
    radius: round3(bandW * RADIUS_K),
    distance,
    fov: fovFor(size.bandH, distance),
    segments: segmentsFor(bandW),
  };
}

/* --- the bend ------------------------------------------------------------- */

/** A point at flat world x, wrapped onto the cylinder: x, z and its angle. */
export function bendPoint(
  wx: number,
  radius: number
): { x: number; z: number; a: number } {
  const a = wx / radius;
  return { x: radius * Math.sin(a), z: radius * (Math.cos(a) - 1), a };
}

/** Screen x (px from the band's centre) of a point at x, z. */
export function projectX(x: number, z: number, distance: number): number {
  return (x * distance) / (distance - z);
}

/** Card i's flat centre (px from the band's centre) at this offset. */
export function cardCentre(
  i: number,
  offset: number,
  layout: RibbonLayout
): number {
  return (i - offset) * layout.pitch;
}

/**
 * Is a card centred at flat x drawn inside the band? It must not reach the
 * back of the cylinder (|a| < 90deg at its far edge), and its drawn edges
 * must overlap the band.
 */
export function isCardVisible(cx: number, layout: RibbonLayout): boolean {
  const { cardW, radius, distance, bandW } = layout;
  const near = Math.abs(cx) - cardW / 2;
  const far = Math.abs(cx) + cardW / 2;
  if (far / radius >= Math.PI / 2) return false;
  if (near <= 0) return true;
  const edge = bendPoint(near, radius);
  return projectX(edge.x, edge.z, distance) < bandW / 2;
}

export type CardPose = {
  /** The card's flat centre, px. */
  cx: number;
  /** Its centre on the cylinder, px (z <= 0: away from the viewer). */
  x: number;
  z: number;
  /** Its turn about the vertical axis, radians (tangent to the cylinder). */
  a: number;
  visible: boolean;
};

/** Card i at this offset: where its centre sits on the cylinder, and its turn. */
export function cardPose(
  i: number,
  offset: number,
  layout: RibbonLayout
): CardPose {
  const cx = cardCentre(i, offset, layout);
  const visible = isCardVisible(cx, layout);
  const { x, z, a } = bendPoint(cx, layout.radius);
  return { cx, x, z, a, visible };
}

/**
 * The DOM card's transform for a pose, under `perspective: distance px`
 * from the band's centre: the card's chord of the cylinder. A card past the
 * band is parked flat just outside it (so it can never wrap into view).
 */
export function cardTransform(pose: CardPose, layout: RibbonLayout): string {
  if (!pose.visible) {
    const side = pose.cx < 0 ? -1 : 1;
    const x = side * (layout.bandW / 2 + layout.cardW);
    return `translate3d(${round3(x)}px, 0px, 0px)`;
  }
  return `translate3d(${round3(pose.x)}px, 0px, ${round3(pose.z)}px) rotateY(${round3(pose.a)}rad)`;
}

/* --- the RGB shift --------------------------------------------------------- */

/** uVel's target for an offset velocity (cards per second): clamped. */
export function velocityShift(cardsPerSecond: number): number {
  if (!Number.isFinite(cardsPerSecond)) return 0;
  return clamp(cardsPerSecond * VEL_GAIN, -VEL_MAX, VEL_MAX);
}

/** Ease `current` toward `target` over dt seconds (frame-rate independent). */
export function dampTo(
  current: number,
  target: number,
  lambda: number,
  dt: number
): number {
  if (!(dt > 0)) return current;
  return target + (current - target) * Math.exp(-lambda * dt);
}

/* --- textures -------------------------------------------------------------- */

/** A texture's size for an image this big: at most MAX_TEXTURE_PX a side. */
export function textureSize(
  width: number,
  height: number
): { width: number; height: number } {
  const scale = Math.min(1, MAX_TEXTURE_PX / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/* --- the caption ------------------------------------------------------------ */

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "03 / 08" for card index 2 of 8. */
export function formatCount(i: number, n: number): string {
  return `${pad2(i + 1)} / ${pad2(n)}`;
}

/** "title · summary · 03 / 08": the caption under the centre card. */
export function captionOf(
  item: { title: string; summary: string },
  i: number,
  n: number
): string {
  return `${item.title} · ${item.summary} · ${formatCount(i, n)}`;
}

/* --- colour ----------------------------------------------------------------- */

/**
 * An oklch colour (L 0..1, C, h in degrees) as linear-sRGB channels, 0..1:
 * the shader works in linear light, before <colorspace_fragment>.
 */
export function oklchToLinearSrgb(
  l: number,
  c: number,
  h: number
): [number, number, number] {
  const hr = (h * Math.PI) / 180;
  const a = c * Math.cos(hr);
  const b = c * Math.sin(hr);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    clamp01(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1),
    clamp01(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1),
    clamp01(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1),
  ];
}

/** The paper token, oklch(96.5% 0.004 260), in linear sRGB. */
export const PAPER_LINEAR = oklchToLinearSrgb(0.965, 0.004, 260);
