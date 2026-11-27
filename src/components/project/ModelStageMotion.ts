/**
 * The pure parts of the model stage: keyboard and pointer input for the
 * turntable, when to draw the next frame, and how to frame a model. No React
 * and no three.js values, so all of it is unit-tested without a canvas.
 *
 * The turn itself is the kit's robot physics (motion/robot-physics): drag or
 * arrow keys turn the model, a flick coasts, and 2.5 s after the last touch it
 * eases back to its resting pose, then stops asking for frames.
 */

import {
  holdEndsAt,
  isSettled,
  type RobotState,
} from "@/components/motion/robot-physics";

// ------------------------------------------------------------------ keyboard

/** One arrow-key press turns the model by 15 degrees. */
export const KEY_STEP_RAD = Math.PI / 12;

export type TurntableKeyAction =
  { type: "nudge"; delta: number } | { type: "reset" };

/**
 * The keyboard alternative to dragging: ←/→ turn (→ brings the right side
 * forward, as a drag to the right does), Home or Escape returns to rest.
 * Anything else is not ours (null), so it keeps its default behaviour.
 */
export function turntableKeyAction(key: string): TurntableKeyAction | null {
  switch (key) {
    case "ArrowRight":
      return { type: "nudge", delta: KEY_STEP_RAD };
    case "ArrowLeft":
      return { type: "nudge", delta: -KEY_STEP_RAD };
    case "Home":
    case "Escape":
      return { type: "reset" };
    default:
      return null;
  }
}

// ------------------------------------------------------------------- pointer

export type TurntablePointerHandlers = {
  /** A primary button / touch went down on the canvas. */
  press: (now: number) => void;
  /** It moved `dx` CSS px horizontally over `dtMs`. */
  drag: (dx: number, dtMs: number, now: number) => void;
  /** It was released, cancelled (e.g. the page started scrolling) or lost. */
  release: (now: number) => void;
};

/**
 * Wires drag-to-turn onto an element (the canvas). Horizontal moves turn the
 * model; `touch-action: pan-y` leaves vertical swipes to the page, so a phone
 * still scrolls past the stage. Returns the cleanup.
 */
export function attachTurntablePointer(
  el: HTMLElement,
  handlers: TurntablePointerHandlers,
  clock: () => number = () => performance.now()
): () => void {
  let pointerId: number | null = null;
  let lastX = 0;
  let lastAt = 0;

  const down = (e: PointerEvent) => {
    if (pointerId !== null) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerId = e.pointerId;
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // jsdom and some synthetic events have no active pointer to capture
    }
    lastX = e.clientX;
    lastAt = clock();
    el.style.cursor = "grabbing";
    handlers.press(lastAt);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    const now = clock();
    const dx = e.clientX - lastX;
    const dtMs = now - lastAt;
    lastX = e.clientX;
    lastAt = now;
    if (dx !== 0) handlers.drag(dx, dtMs, now);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    el.style.cursor = "grab";
    handlers.release(clock());
  };

  const previous = { cursor: el.style.cursor, touch: el.style.touchAction };
  el.style.cursor = "grab";
  el.style.touchAction = "pan-y";
  const events: Array<[string, (e: PointerEvent) => void]> = [
    ["pointerdown", down],
    ["pointermove", move],
    ["pointerup", up],
    ["pointercancel", up],
    ["lostpointercapture", up],
  ];
  for (const [type, fn] of events)
    el.addEventListener(type, fn as EventListener);
  return () => {
    for (const [type, fn] of events)
      el.removeEventListener(type, fn as EventListener);
    el.style.cursor = previous.cursor;
    el.style.touchAction = previous.touch;
  };
}

// ------------------------------------------------------------------- frames

export type FrameRequest =
  /** Something moves: draw the next frame. */
  | { type: "frame" }
  /** Held still until `at` (ms), then it eases back: wake up then. */
  | { type: "wake"; at: number }
  /** Settled: nothing changes without new input. */
  | { type: "sleep" };

/**
 * What a demand-mode stage should do after advancing the turntable to `now`.
 * A held pose (after a drag or key press) needs no frames until its hold ends,
 * so a stage sleeps through the hold instead of drawing the same frame.
 */
export function nextFrameRequest(state: RobotState, now: number): FrameRequest {
  if (isSettled(state)) return { type: "sleep" };
  if (state.dragging) return { type: "sleep" }; // pointer moves request frames
  const holdEnd = holdEndsAt(state);
  if (state.velocity === 0 && now < holdEnd)
    return { type: "wake", at: holdEnd };
  return { type: "frame" };
}

/**
 * A looping clip (the robot's Idle) plays this long after the stage goes live
 * or is touched, then finishes the loop it is in and parks on its first frame
 * (the poster's pose): a stage that is merely being read costs no frames.
 */
export const CLIP_AWAKE_MS = 6000;

export type ClipStep =
  /** Keep playing: draw the next frame. */
  | "play"
  /** The awake time is over and the loop just came round: stop on frame 0. */
  | "park";

/**
 * What an animated stage does after the mixer has advanced a frame. `time` and
 * `prevTime` are the clip's playback time now and one drawn frame ago; time
 * going backwards means the loop wrapped.
 */
export function clipStep(input: {
  now: number;
  awakeUntil: number;
  time: number;
  prevTime: number;
}): ClipStep {
  if (input.now < input.awakeUntil) return "play";
  return input.time < input.prevTime ? "park" : "play";
}

// ------------------------------------------------------------------- framing

export type Vec3 = [number, number, number];

export type Bounds = { min: Vec3; max: Vec3 };

export type Fit = {
  /** Uniform scale for the model. */
  scale: number;
  /** Translation applied after scaling: centres the model on the origin. */
  offset: Vec3;
  /** y of the model's base after fitting (where a contact shadow goes). */
  bottom: number;
  /** Largest distance from the turning axis after fitting. */
  radius: number;
};

/**
 * Height and turning diameter the default framing gives a model, in world
 * units. The kit's Stage camera (fov 30 at 6.2 units) sees 3.32 units of height
 * and, on a 4:3 stage, 4.43 of width: 2.1 tall leaves air above and below, and
 * 2.9 across keeps a long model inside the frame whichever way it is turned.
 */
export const FIT_HEIGHT = 2.1;
export const FIT_DIAMETER = 2.9;

/**
 * Scale and centre a model so it fills the stage the same way whatever its
 * units: it stands centred on the turning axis (x/z) and on y = 0, as large as
 * fits both FIT_HEIGHT and, turned any way, FIT_DIAMETER (times `fill`).
 */
export function fitBounds({ min, max }: Bounds, fill = 1): Fit {
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  if (!size.every((s) => Number.isFinite(s) && s >= 0))
    throw new RangeError("fitBounds needs finite, ordered bounds");
  const centre: Vec3 = [
    (min[0] + max[0]) / 2,
    (min[1] + max[1]) / 2,
    (min[2] + max[2]) / 2,
  ];
  const turning = Math.hypot(size[0] / 2, size[2] / 2);
  const byHeight = size[1] > 0 ? FIT_HEIGHT / size[1] : Infinity;
  const byWidth = turning > 0 ? FIT_DIAMETER / (2 * turning) : Infinity;
  const raw = Math.min(byHeight, byWidth);
  const scale = (Number.isFinite(raw) ? raw : 1) * fill;
  return {
    scale,
    offset: [-centre[0] * scale, -centre[1] * scale, -centre[2] * scale],
    bottom: -(size[1] / 2) * scale,
    radius: turning * scale,
  };
}

/** The Stage camera's distance from the target (the kit default). */
export const CAMERA_DISTANCE = 6.2;

/** Camera position `elevation` degrees above a target at the origin. */
export function cameraFor(
  elevationDeg: number,
  distance = CAMERA_DISTANCE
): Vec3 {
  const e = (elevationDeg * Math.PI) / 180;
  return [0, distance * Math.sin(e), distance * Math.cos(e)];
}
