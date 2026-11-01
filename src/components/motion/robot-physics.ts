/**
 * Yaw-only physics for the hero robot. Pure and framework-free: every function
 * takes a state and returns a NEW state, so the R3F side can keep it in a ref,
 * advance it in useFrame and stop asking for frames once `isSettled` is true
 * (frameloop="demand" then sleeps).
 *
 * Three behaviours, in priority order:
 *   1. Drag: the hand owns the yaw (0.008 rad per px). Nothing else moves it.
 *      Keyboard `nudge` turns it the same way, a step at a time.
 *   2. Inertia: after release the robot coasts on the last drag velocity,
 *      decaying exponentially (integrated exactly, so every frame rate coasts
 *      the same distance), and stops dead below 0.001 rad/s.
 *   3. Follow: the robot glances towards the pointer (±0.11 rad across the
 *      stage), easing with a frame-rate independent factor, the short way
 *      round. After a drag or nudge it holds the pose for 2.5 s
 *      (`holdEndsAt`) before it returns to following; `reset` ends the hold.
 *
 * The yaw is kept in (−π, π] (`wrapAngle`), and one step never advances more
 * than 100 ms, so a demand-mode sleep or a hidden tab neither snaps nor flings
 * the robot when frames resume.
 *
 * No idle spin and no pitch, by design.
 */

export type RobotState = {
  /** Rotation about the vertical axis, rad. */
  yaw: number;
  /** Coasting speed, rad/s (set by drag moves, decays after release). */
  velocity: number;
  dragging: boolean;
  /** Timestamp (ms) of the last drag move, release or nudge; -Infinity until the first (and after reset). */
  lastDragAt: number;
  /** Yaw the robot eases towards when it is not being held, rad. */
  followTarget: number;
};

/** Follow target per unit of normalised pointer x: ±0.5 → ±0.11 rad. */
export const FOLLOW_GAIN = 0.22;
/** Yaw added per horizontal pixel dragged, rad. */
export const DRAG_RAD_PER_PX = 0.008;
/** Inertia decay rate: velocity *= exp(-INERTIA_DECAY · dt[s]). */
export const INERTIA_DECAY = 4;
/** Below this speed (rad/s) the robot stops dead. */
export const VELOCITY_EPSILON = 0.001;
/** How long the dragged pose is held after the last drag move/release, ms. */
export const HOLD_MS = 2500;
/** Share of the remaining distance to the follow target covered per 60 fps frame. */
export const FOLLOW_EASE = 0.08;
/** Within this distance of the follow target (rad) the yaw counts as arrived. */
export const YAW_EPSILON = 0.0005;
/** The longest time one step may advance, ms; longer gaps count as this. */
export const MAX_STEP_MS = 100;

/** One frame at 60 fps (16.6667 ms): the unit FOLLOW_EASE is defined against. */
const FRAME_MS = 1000 / 60;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const TAU = 2 * Math.PI;

/** The same angle in (−π, π]: −π itself becomes π. */
export function wrapAngle(angle: number): number {
  // in range already: return it untouched (the modulo below rounds)
  if (angle > -Math.PI && angle <= Math.PI) return angle;
  const wrapped = Math.PI - ((((Math.PI - angle) % TAU) + TAU) % TAU);
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

export function createRobotState(): RobotState {
  return {
    yaw: 0,
    velocity: 0,
    dragging: false,
    lastDragAt: -Infinity,
    followTarget: 0,
  };
}

/**
 * The pointer moved over the stage. `nx` is its x normalised to [-0.5, 0.5]
 * across the stage (values outside are clamped; NaN counts as centre). Hover
 * only ever moves the follow target: it is never a drag.
 */
export function pointerFollow(state: RobotState, nx: number): RobotState {
  const x = Number.isNaN(nx) ? 0 : clamp(nx, -0.5, 0.5);
  return { ...state, followTarget: x * FOLLOW_GAIN };
}

/** The visitor grabbed the robot: it stops coasting and follows the hand. */
export function dragStart(state: RobotState, now: number): RobotState {
  // A press on its own is not a drag move: lastDragAt changes on move and release.
  void now;
  return { ...state, dragging: true, velocity: 0 };
}

/**
 * The hand moved `dxPx` horizontally over `dtMs`. The yaw follows the hand and
 * the velocity becomes this move's speed (unchanged when `dtMs` ≤ 0, e.g. two
 * events with the same timestamp).
 */
export function dragMove(
  state: RobotState,
  dxPx: number,
  dtMs: number,
  now: number
): RobotState {
  const delta = dxPx * DRAG_RAD_PER_PX;
  return {
    ...state,
    yaw: wrapAngle(state.yaw + delta),
    velocity: dtMs > 0 ? delta / (dtMs / 1000) : state.velocity,
    lastDragAt: now,
  };
}

/** The hand let go. The velocity is kept, so the robot coasts. */
export function dragEnd(state: RobotState, now: number): RobotState {
  return { ...state, dragging: false, lastDragAt: now };
}

/**
 * A keyboard step: turn by `deltaRad` at time `now` (ms). Like a drag move
 * with no flick: the pose is held for HOLD_MS from `now`, nothing coasts.
 */
export function nudge(
  state: RobotState,
  deltaRad: number,
  now: number
): RobotState {
  return {
    ...state,
    yaw: wrapAngle(state.yaw + deltaRad),
    velocity: 0,
    lastDragAt: now,
  };
}

/**
 * End any hold (and any coast or drag) so the robot eases back to following
 * from where it is, e.g. on Escape or Home.
 */
export function reset(state: RobotState): RobotState {
  return { ...state, velocity: 0, dragging: false, lastDragAt: -Infinity };
}

/**
 * When the held pose is released (ms): the first `now` at which `step`
 * follows again. A demand-mode scene that has gone to sleep can set one
 * timeout for it. -Infinity if the robot was never held.
 */
export function holdEndsAt(state: RobotState): number {
  return state.lastDragAt + HOLD_MS;
}

/**
 * Advance the robot by `dtMs` at time `now` (ms). Negative steps count as 0
 * and steps longer than MAX_STEP_MS as MAX_STEP_MS.
 */
export function step(state: RobotState, dtMs: number, now: number): RobotState {
  if (state.dragging) return { ...state };

  const ms = clamp(dtMs, 0, MAX_STEP_MS);
  const dt = ms / 1000;

  // 1. Inertia, integrated exactly: v(t) = v·e^(−kt), so the yaw gains
  // ∫v(t)dt = v·(1 − e^(−k·dt))/k over the step, whatever its length.
  const decay = Math.exp(-INERTIA_DECAY * dt);
  let yaw = state.yaw + (state.velocity * (1 - decay)) / INERTIA_DECAY;
  let velocity = state.velocity * decay;
  if (Math.abs(velocity) < VELOCITY_EPSILON) velocity = 0;

  // 2. Follow / return-to-pose, once the held pose has been held long enough,
  // along the shorter way round.
  if (now >= holdEndsAt(state)) {
    const k = 1 - Math.pow(1 - FOLLOW_EASE, ms / FRAME_MS);
    yaw += wrapAngle(state.followTarget - yaw) * k;
  }

  return { ...state, yaw: wrapAngle(yaw), velocity };
}

/** Nothing left to animate: not held, not coasting, and on its follow target. */
export function isSettled(state: RobotState): boolean {
  return (
    !state.dragging &&
    Math.abs(state.velocity) < VELOCITY_EPSILON &&
    Math.abs(wrapAngle(state.yaw - state.followTarget)) < YAW_EPSILON
  );
}
