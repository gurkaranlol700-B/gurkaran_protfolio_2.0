/**
 * The WORKS drum, as pure maths (master plan section 8). No DOM, no React:
 * the home ring -> drum scene and the /work archive drum both build their
 * CSS 3D transforms from these numbers, and every rule here is unit-tested.
 *
 * Units: angles in degrees, lengths in CSS px, `rotation` in steps (one
 * step = one card; fractional while a drag is under the finger).
 *
 * Axes are CSS's: x right, y DOWN, z towards the viewer. A CSS
 * `rotateX(a)` turns the face's normal (0, 0, 1) to (0, -sin a, cos a).
 *
 * Drum (a cylinder about the horizontal axis):
 *   N' = max(N, 6), theta = 360 / N', R = ((h + gap) / 2) / tan(pi / N')
 *   face in slot k:  { x: 0, y: -R sin(k theta), z: R cos(k theta), rotationX: k theta }
 *   container:       translateZ(-R) rotateX(-rotation * theta)
 * so the front card lands at z = 0 (crisp text) and each step turns the
 * container by -theta (-60 deg for six cards). Section 8 writes the container
 * as "rotateX(index * theta)": that is this counter-rotation; with CSS's
 * y-down axes it has to carry the minus sign to bring slot `index` to the
 * front (proved by the "front card at z = 0" tests).
 *
 *   - Wrap only when N >= N' (N >= 6); fewer cards clamp at the ends and
 *     leave the rest of the six slots empty.
 *   - N > 12: a fixed 30 deg step (the 12-slot geometry, so R stays a
 *     sensible size) and only +-3 neighbours of the front card are rendered.
 *
 * Ring (home only): the same faces stand upright on a hexagon in the screen
 * plane, face i at a = i * 360/N - spin: { x: Rr sin a, y: -Rr cos a, z: 0 },
 * with the whole ring tilted rotateX(14 deg). The fold tweens ONE value
 * (0 ring -> 1 drum) and both the faces and the container lerp between
 * these precomputed plain poses; we write the transforms ourselves because
 * GSAP's fixed transform order cannot interpolate translate-rotate chains.
 */

export type Pose = { x: number; y: number; z: number; rotationX: number };

/** The container's own transform: translateZ(z) rotateX(rotationX). */
export type ContainerPose = { z: number; rotationX: number };

export type DrumLayout = {
  /** N: the cards on the drum. */
  count: number;
  /** N': the slots round the drum (12 when N > 12). */
  slots: number;
  /** Degrees per step (360 / N'; 30 when N > 12). */
  theta: number;
  /** Distance from the drum's axis to each face, px. */
  radius: number;
  /** Rotation wraps past the ends (N >= N') instead of clamping. */
  wrap: boolean;
  /** Neighbours rendered on each side of the front card; null: all. */
  window: number | null;
};

/** A drum always has at least six slots (a hexagon, 60 deg a card). */
export const MIN_SLOTS = 6;
/** Above this many cards the drum stops growing: a fixed 30 deg step. */
export const MAX_ROUND = 12;
export const LARGE_THETA = 30;
/** Neighbours rendered each side of the front card when N > MAX_ROUND. */
export const LARGE_WINDOW = 3;
/** The ring's tilt (section 8): rotateX(14 deg). */
export const RING_TILT = 14;

const DEG = Math.PI / 180;

/** Clean up float noise (-0, 1e-15) so transforms and tests stay exact. */
function tidy(value: number): number {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** True modulo: mod(-1, 6) === 5. */
export function mod(value: number, n: number): number {
  return ((value % n) + n) % n;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * The drum's geometry for `count` cards of `faceHeight` px, `gap` px apart
 * along the curve.
 */
export function drumLayout(
  count: number,
  faceHeight: number,
  gap: number
): DrumLayout {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(
      `drumLayout: count must be a whole number, got ${count}`
    );
  }
  if (!(faceHeight > 0) || !(gap >= 0)) {
    throw new RangeError("drumLayout: faceHeight must be > 0 and gap >= 0");
  }
  const large = count > MAX_ROUND;
  const nPrime = Math.max(count, MIN_SLOTS);
  const slots = large ? 360 / LARGE_THETA : nPrime;
  const theta = 360 / slots;
  // R = ((h + gap) / 2) / tan(pi / N'), with N' the slots actually used.
  const radius = (faceHeight + gap) / 2 / Math.tan(Math.PI / slots);
  return {
    count,
    slots,
    theta,
    radius,
    wrap: count >= nPrime,
    window: large ? LARGE_WINDOW : null,
  };
}

/* --- indices and rotation ------------------------------------------------- */

/** The card a whole-step rotation shows at the front. */
export function indexAt(layout: DrumLayout, rotation: number): number {
  const step = Math.round(rotation);
  if (layout.count === 0) return 0;
  return layout.wrap
    ? mod(step, layout.count)
    : clamp(step, 0, layout.count - 1);
}

/** Keep a rotation target legal: any whole step when wrapping, else 0..N-1. */
export function limitRotation(layout: DrumLayout, rotation: number): number {
  if (layout.wrap || layout.count === 0) return rotation;
  return clamp(rotation, 0, layout.count - 1);
}

/**
 * The slot card `index` sits in, for the drum turned to `rotation`. Wrapping
 * drums pick the copy of the card nearest the front, so a card never swings
 * the long way round; clamped drums keep slot = index.
 */
export function slotFor(
  layout: DrumLayout,
  index: number,
  rotation: number
): number {
  if (!layout.wrap) return index;
  const n = layout.count;
  return index + n * Math.round((rotation - index) / n);
}

/**
 * The cards to render for `rotation`, in index order. All of them, unless
 * N > 12: then the front card and +-3 neighbours (wrapping), which covers
 * every face turned less than 90 deg from the viewer.
 */
export function renderedIndices(
  layout: DrumLayout,
  rotation: number
): number[] {
  const n = layout.count;
  if (layout.window === null) return Array.from({ length: n }, (_, i) => i);
  const centre = Math.round(rotation);
  const out = new Set<number>();
  for (let k = centre - layout.window; k <= centre + layout.window; k++) {
    out.add(mod(k, n));
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * The step to go to after `delta` steps from `target` (arrow keys, the
 * wheel, a step from the scroll). Wrapping drums keep counting (the
 * rotation is unbounded; indexAt folds it back); clamped ones stop.
 */
export function stepTarget(
  layout: DrumLayout,
  target: number,
  delta: number
): number {
  return limitRotation(layout, Math.round(target) + delta);
}

/**
 * The whole-step rotation that shows card `index`, nearest to `from`: a
 * wrapping drum takes the short way round (Home on a 17-card drum turned to
 * 16 goes forward one step to 17, not back sixteen).
 */
export function rotationFor(
  layout: DrumLayout,
  index: number,
  from: number
): number {
  return slotFor(layout, index, from);
}

/* --- poses ---------------------------------------------------------------- */

/** Where the face in slot `slot` sits on the drum. */
export function drumFacePose(layout: DrumLayout, slot: number): Pose {
  const angle = slot * layout.theta;
  return {
    x: 0,
    y: tidy(-layout.radius * Math.sin(angle * DEG)),
    z: tidy(layout.radius * Math.cos(angle * DEG)),
    rotationX: tidy(angle),
  };
}

/** The drum container: back by R, turned so `rotation` faces front. */
export function drumContainerPose(
  layout: DrumLayout,
  rotation: number
): ContainerPose {
  return {
    z: tidy(-layout.radius),
    rotationX: tidy(-rotation * layout.theta),
  };
}

/**
 * Face `index` of `count` on the ring: upright, in the screen plane, on a
 * circle of `radius` (a hexagon for six), `spin` degrees round; face 0 at
 * 12 o'clock.
 */
export function ringFacePose(
  index: number,
  count: number,
  radius: number,
  spin = 0
): Pose {
  const a = (index * 360) / Math.max(count, 1) - spin;
  return {
    x: tidy(radius * Math.sin(a * DEG)),
    y: tidy(-radius * Math.cos(a * DEG)),
    z: 0,
    rotationX: 0,
  };
}

/** The ring container: pushed back `depth` px to fit, tilted 14 deg. */
export function ringContainerPose(depth: number): ContainerPose {
  return { z: tidy(-Math.abs(depth)), rotationX: RING_TILT };
}

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return {
    x: tidy(lerp(a.x, b.x, t)),
    y: tidy(lerp(a.y, b.y, t)),
    z: tidy(lerp(a.z, b.z, t)),
    rotationX: tidy(lerp(a.rotationX, b.rotationX, t)),
  };
}

export function lerpContainer(
  a: ContainerPose,
  b: ContainerPose,
  t: number
): ContainerPose {
  return {
    z: tidy(lerp(a.z, b.z, t)),
    rotationX: tidy(lerp(a.rotationX, b.rotationX, t)),
  };
}

/** A face's CSS transform: translate3d(x, y, z) rotateX(a). */
export function faceTransform({ x, y, z, rotationX }: Pose): string {
  return `translate3d(${tidy(x)}px, ${tidy(y)}px, ${tidy(z)}px) rotateX(${tidy(rotationX)}deg)`;
}

/** The container's CSS transform: translateZ(z) rotateX(a). */
export function containerTransform({ z, rotationX }: ContainerPose): string {
  return `translateZ(${tidy(z)}px) rotateX(${tidy(rotationX)}deg)`;
}

/**
 * Multiply out container then face, for the face's place in the viewer's
 * space (x, y, z) and its total tilt. Rotations about parallel x axes add.
 * Used by tests to prove where a card ends up, and by the renderer to test
 * whether a face is turned away.
 */
export function composePose(container: ContainerPose, face: Pose): Pose {
  const a = container.rotationX * DEG;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return {
    x: tidy(face.x),
    y: tidy(face.y * cos - face.z * sin),
    z: tidy(face.y * sin + face.z * cos + container.z),
    rotationX: tidy(container.rotationX + face.rotationX),
  };
}

/* --- the fold ------------------------------------------------------------- */

export type FoldGeometry = {
  layout: DrumLayout;
  /** The ring's radius, px (face centres). */
  ringRadius: number;
  /** How far back the ring sits so it fits the stage, px (>= 0). */
  ringDepth: number;
};

/**
 * Face `index`'s pose at `fold` (0 ring -> 1 drum) with the drum turned to
 * `rotation`. Both ends are plain precomputed poses; only `fold` moves.
 */
export function foldedFacePose(
  geometry: FoldGeometry,
  index: number,
  rotation: number,
  fold: number
): Pose {
  const { layout } = geometry;
  const drum = drumFacePose(layout, slotFor(layout, index, rotation));
  if (fold >= 1) return drum;
  const ring = ringFacePose(index, layout.count, geometry.ringRadius);
  return lerpPose(ring, drum, clamp(fold, 0, 1));
}

/** The container's pose at `fold` with the drum turned to `rotation`. */
export function foldedContainerPose(
  geometry: FoldGeometry,
  rotation: number,
  fold: number
): ContainerPose {
  const drum = drumContainerPose(geometry.layout, rotation);
  if (fold >= 1) return drum;
  return lerpContainer(
    ringContainerPose(geometry.ringDepth),
    drum,
    clamp(fold, 0, 1)
  );
}

/**
 * How far face `index` is turned from the viewer, -180..180 deg: the
 * container's tilt plus the face's own, at this fold.
 */
export function faceAngle(
  geometry: FoldGeometry,
  index: number,
  rotation: number,
  fold: number
): number {
  const f = clamp(fold, 0, 1);
  const container = foldedContainerPose(geometry, rotation, f).rotationX;
  const own = foldedFacePose(geometry, index, rotation, f).rotationX;
  return tidy(normaliseAngle(container + own));
}

/** Any angle to -180 < a <= 180. */
export function normaliseAngle(angle: number): number {
  const a = mod(angle + 180, 360) - 180;
  return a === -180 ? 180 : a;
}

/**
 * Is the face turned towards the viewer? A face at or past +-90 deg is
 * edge-on or showing its back: it gets visibility:hidden and `inert`
 * (Safari still hit-tests back faces of a preserve-3d tree).
 */
export function isFacing(angle: number): boolean {
  return Math.abs(normaliseAngle(angle)) < 90 - 1e-6;
}

/** How steeply faces fade with their angle (cos^p). */
export const FADE_POWER = 0.6;

/**
 * Faces fade with their angle, cos(a)^0.6: 1 at the front, about .66 at
 * 60 deg, and 0 by 90 deg, where isFacing hides them. Reaching 0 exactly
 * there means a face folding round the back never pops out of view.
 */
export function faceOpacity(angle: number): number {
  const cos = Math.cos(normaliseAngle(angle) * DEG);
  if (cos <= 1e-9) return 0;
  return tidy(Math.pow(cos, FADE_POWER));
}

/* --- ring sizing ---------------------------------------------------------- */

/**
 * The ring radius for faces `faceWidth` wide: a hexagon's neighbours sit
 * R sin 60 apart sideways, so R >= w / sin 60 keeps them from overlapping.
 */
export function ringRadiusFor(faceWidth: number, gap: number): number {
  return (faceWidth + gap) / Math.sin(60 * DEG);
}

/**
 * How far back (px, >= 0) a ring `ringHeight` tall must sit under
 * `perspective` to look no taller than `available`: perspective scales by
 * p / (p + depth).
 */
export function ringDepthFor(
  perspective: number,
  ringHeight: number,
  available: number
): number {
  if (!(available > 0) || ringHeight <= available) return 0;
  return tidy(perspective * (ringHeight / available - 1));
}

/* --- input ---------------------------------------------------------------- */

/**
 * The rotation under a drag: `deltaPx` of pointer travel at `stepPx` a
 * card. Dragging down turns the drum the way a finger turns a real wheel
 * (the card above rolls down to the front: the next one). Past the ends of
 * a clamped drum it gives with a third of the pull (rubber band).
 */
export function dragRotation(
  layout: DrumLayout,
  startRotation: number,
  deltaPx: number,
  stepPx: number
): number {
  const raw = startRotation + deltaPx / stepPx;
  if (layout.wrap || layout.count === 0) return raw;
  const max = layout.count - 1;
  if (raw < 0) return raw / 3;
  if (raw > max) return max + (raw - max) / 3;
  return raw;
}

/** How far ahead (seconds) a release velocity carries the drum. */
export const FLICK_SECONDS = 0.18;
/** A release faster than this (steps/s) always moves at least one card. */
export const FLICK_MIN = 1.2;
/** However hard the flick, it carries on at most this many cards. */
export const MAX_CARRY = 3;

/**
 * Where a released drag settles: the rotation carried on by its velocity
 * (steps per second) for FLICK_SECONDS (at most MAX_CARRY cards), rounded
 * to a card. A flick moves at least one card from where the drag started.
 */
export function snapRotation(
  layout: DrumLayout,
  startRotation: number,
  rotation: number,
  velocity: number
): number {
  const carry = clamp(velocity * FLICK_SECONDS, -MAX_CARRY, MAX_CARRY);
  // `|| 0`: Math.round(-0.4) is -0
  let target = Math.round(rotation + carry) || 0;
  const start = Math.round(startRotation);
  if (target === start && Math.abs(velocity) >= FLICK_MIN) {
    target = start + Math.sign(velocity);
  }
  return limitRotation(layout, target);
}

export type Sample = { t: number; y: number };

/** Pointer velocity (px per second) over the last `windowMs` of samples. */
export function releaseVelocity(
  samples: readonly Sample[],
  windowMs = 100
): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = samples[samples.length - 2];
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break;
    first = samples[i];
  }
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return ((last.y - first.y) / dt) * 1000;
}

export type WheelStepper = {
  /** Feed one wheel event (px, ms); returns the step it fires: -1, 0 or 1. */
  push(deltaY: number, time: number): -1 | 0 | 1;
  reset(): void;
};

/** Wheel: +-60 px per step. */
export const WHEEL_STEP_PX = 60;
/** Wheel: re-arm after this long without wheel events (trackpad inertia). */
export const WHEEL_REARM_MS = 150;

/**
 * One step per wheel gesture: deltas add up to +-`threshold` px, fire one
 * step, then lock until `rearmMs` passes with no wheel events at all. A
 * fixed lockout (350 ms) would let a trackpad's inertia, which can stream
 * events for a second, fire a second step.
 */
export function createWheelStepper(
  threshold = WHEEL_STEP_PX,
  rearmMs = WHEEL_REARM_MS
): WheelStepper {
  let total = 0;
  let armed = true;
  let last = -Infinity;
  return {
    push(deltaY, time) {
      if (time - last >= rearmMs) {
        armed = true;
        total = 0;
      }
      last = time;
      if (!armed || deltaY === 0) return 0;
      total += deltaY;
      if (Math.abs(total) < threshold) return 0;
      const step = total > 0 ? 1 : -1;
      total = 0;
      armed = false;
      return step;
    },
    reset() {
      total = 0;
      armed = true;
      last = -Infinity;
    },
  };
}

/** A wheel event's delta in px (line and page modes converted). */
export function wheelPixels(
  delta: number,
  deltaMode: number,
  pageHeight: number
): number {
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * pageHeight;
  return delta;
}

/* --- transitions ---------------------------------------------------------- */

export type DrumState = { fold: number; rotation: number };

export type Phase =
  { kind: "fold"; to: number } | { kind: "rotate"; to: number };

/**
 * The phases from one state to another. The drum only turns while fully
 * folded and only folds at rotation 0, so a face never changes slot while
 * it is between the ring and the drum: drum -> ring turns back to the first
 * card, then unfolds; ring -> drum folds, then turns.
 */
export function planTransition(from: DrumState, to: DrumState): Phase[] {
  const phases: Phase[] = [];
  const folding = to.fold !== from.fold;
  if (folding && from.rotation !== 0) {
    phases.push({ kind: "rotate", to: 0 });
  }
  if (folding) phases.push({ kind: "fold", to: to.fold });
  const rotationNow = folding ? 0 : from.rotation;
  if (to.rotation !== rotationNow) {
    phases.push({ kind: "rotate", to: to.rotation });
  }
  return phases;
}

/** Seconds for a phase: .55 s a step, a little longer for long turns. */
export function phaseSeconds(steps: number): number {
  const n = Math.abs(steps);
  if (n <= 1) return 0.55;
  return Math.min(1.1, 0.55 + 0.1 * (n - 1));
}
