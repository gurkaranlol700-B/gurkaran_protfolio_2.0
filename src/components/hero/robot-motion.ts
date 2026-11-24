/**
 * Everything that moves the hero robot, as plain TypeScript (no React, no
 * three.js), so it is unit-tested and shared by both sides of the stage:
 *
 * - the DOM side (RobotStage) feeds it pointer, drag and keyboard input;
 * - the WebGL side (RobotScene) advances it once per drawn frame and asks
 *   whether to draw another one.
 *
 * The body's yaw is the pure `robot-physics` (follow, drag, inertia, hold,
 * keyboard nudge). On top of it:
 *
 * - Gaze: the Head group turns towards the pointer, at most ±0.25 rad of yaw
 *   (relative to the body) and ±0.12 rad of pitch, eased. Body follow plus
 *   neck together reach ±0.36 rad, so the robot keeps looking at the visitor
 *   while its body is turned (it never looks further than its neck allows).
 * - Breath: the reactor core's emissive intensity, 0.85–1.0 over 3.2 s. It
 *   is the only idle motion and is drawn at most 30 fps (BREATH_FRAME_MS).
 */

import {
  MAX_STEP_MS,
  createRobotState,
  dragEnd,
  dragMove,
  dragStart,
  holdEndsAt,
  isSettled,
  nudge,
  pointerFollow,
  reset,
  step,
  wrapAngle,
  type RobotState,
} from "@/components/motion/robot-physics";

/** Neck range: yaw relative to the body, rad. */
export const HEAD_MAX_YAW = 0.25;
/** Neck range: pitch, rad (positive looks down). */
export const HEAD_MAX_PITCH = 0.12;
/** How far the gaze reaches at the edge of the hero: body follow + neck, rad. */
export const GAZE_MAX_YAW = 0.36;
/** Share of the remaining head turn covered per 60 fps frame. */
export const HEAD_EASE = 0.1;
/** Within this (rad) the head counts as arrived and snaps to its target. */
export const HEAD_EPSILON = 0.0005;

export const BREATH_MIN = 0.85;
export const BREATH_MAX = 1;
export const BREATH_PERIOD_MS = 3200;
/** The breath is drawn at most this often: 30 fps. */
export const BREATH_FRAME_MS = 1000 / 30;

/** One arrow-key press, rad. */
export const NUDGE_RAD = 0.15;

/** A hand held still this long before letting go is not a flick, ms. */
export const DRAG_STILL_MS = 80;

const FRAME_MS = 1000 / 60;

/**
 * Where the pointer is, seen from the robot's head: x and y in [-1, 1]
 * (right and down positive), or null when there is no pointer to look at.
 */
export type Gaze = { x: number; y: number } | null;

export type Head = { yaw: number; pitch: number };

export type RenderMode =
  /** Following, coasting, being dragged or turning its head: every frame. */
  | "moving"
  /** Settled: only the breath, at most 30 fps. */
  | "idle"
  /** Nothing is drawn: no 3D yet, off-screen, or the tab is hidden. */
  | "paused";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const finite = (value: number) => (Number.isFinite(value) ? value : 0);

/** The head pose that looks at `gaze` from a body turned by `bodyYaw`. */
export function headTarget(gaze: Gaze, bodyYaw: number): Head {
  if (!gaze) return { yaw: 0, pitch: 0 };
  const x = clamp(finite(gaze.x), -1, 1);
  const y = clamp(finite(gaze.y), -1, 1);
  return {
    yaw: clamp(
      wrapAngle(x * GAZE_MAX_YAW - bodyYaw),
      -HEAD_MAX_YAW,
      HEAD_MAX_YAW
    ),
    pitch: y * HEAD_MAX_PITCH,
  };
}

/** Ease the head towards `target` over `dtMs`, frame-rate independent. */
export function stepHead(head: Head, target: Head, dtMs: number): Head {
  const k = 1 - Math.pow(1 - HEAD_EASE, clamp(dtMs, 0, MAX_STEP_MS) / FRAME_MS);
  const ease = (from: number, to: number) => {
    const next = from + (to - from) * k;
    return Math.abs(to - next) < HEAD_EPSILON ? to : next;
  };
  return {
    yaw: ease(head.yaw, target.yaw),
    pitch: ease(head.pitch, target.pitch),
  };
}

export function headSettled(head: Head, target: Head): boolean {
  return (
    Math.abs(head.yaw - target.yaw) < HEAD_EPSILON &&
    Math.abs(head.pitch - target.pitch) < HEAD_EPSILON
  );
}

/** The core's emissive intensity at `now` (ms): 1.0 at 0, 0.85 half a period later. */
export function breath(now: number): number {
  const phase = (2 * Math.PI * now) / BREATH_PERIOD_MS;
  return BREATH_MIN + (BREATH_MAX - BREATH_MIN) * (0.5 + 0.5 * Math.cos(phase));
}

/** `yaw` as the stage mirrors it in `data-yaw`: two decimals, never "-0.00". */
export function formatYaw(yaw: number): string {
  const rounded = Math.round(yaw * 100) / 100;
  return (rounded === 0 ? 0 : rounded).toFixed(2);
}

export type RobotSnapshot = {
  yaw: number;
  mode: RenderMode;
  /** Frames drawn since the scene mounted. */
  frames: number;
};

/**
 * The robot's live state, owned by RobotStage (one per stage) and advanced by
 * RobotScene. Input methods change the state and wake the scene; `advance`
 * steps it to a frame's timestamp.
 */
export class RobotDriver {
  state: RobotState = createRobotState();
  head: Head = { yaw: 0, pitch: 0 };
  gaze: Gaze = null;

  private ambient = true;
  /** A drag move arrived since the last frame / during the frame being drawn. */
  private dragMoved = false;
  private movedThisFrame = false;
  /** When the hand last moved (or grabbed), ms. */
  private lastMoveAt = -Infinity;
  private lastStepAt: number | null = null;
  private frames = 0;
  private mode: RenderMode = "paused";
  private wakeScene: (() => void) | null = null;
  private observer: ((snapshot: RobotSnapshot) => void) | null = null;

  /** The scene is mounted: `wake` asks it for a frame. Returns a detach function. */
  attach(wake: () => void): () => void {
    this.wakeScene = wake;
    this.lastStepAt = null;
    return () => {
      if (this.wakeScene !== wake) return;
      this.wakeScene = null;
      this.frames = 0;
      this.report("paused");
    };
  }

  get attached(): boolean {
    return this.wakeScene !== null;
  }

  /** RobotStage mirrors every change into the stage's data attributes. */
  observe(observer: ((snapshot: RobotSnapshot) => void) | null): void {
    this.observer = observer;
    observer?.(this.snapshot());
  }

  snapshot(): RobotSnapshot {
    return { yaw: this.state.yaw, mode: this.mode, frames: this.frames };
  }

  /**
   * The pointer moved: `nx` is its x across the hero in [-0.5, 0.5] (body
   * follow), `gaze` where it is relative to the head (head turn).
   */
  look(nx: number, gaze: Gaze): void {
    if (!this.ambient) return;
    this.state = pointerFollow(this.state, nx);
    this.gaze = gaze;
    this.wake();
  }

  /** The pointer left the page: face forward again. */
  lookAway(): void {
    if (!this.ambient) return;
    this.state = pointerFollow(this.state, 0);
    this.gaze = null;
    this.wake();
  }

  /**
   * Ambient motion (pointer follow and gaze) on or off. The scene turns it
   * off on a software rasteriser, where each frame costs ~200 ms: a mouse
   * merely crossing the page must not keep it drawing (it starved the page's
   * own smooth scroll). Drag and keys still turn the robot. Turning it off
   * also sends the robot back to its pose.
   */
  setAmbient(on: boolean): void {
    if (on === this.ambient) return;
    if (!on) {
      this.state = pointerFollow(this.state, 0);
      this.gaze = null;
    }
    this.ambient = on;
    this.wake();
  }

  grab(now: number): void {
    this.state = dragStart(this.state, now);
    this.lastMoveAt = now;
    this.wake();
  }

  drag(dxPx: number, dtMs: number, now: number): void {
    this.state = dragMove(this.state, dxPx, dtMs, now);
    this.lastMoveAt = now;
    this.dragMoved = true;
    this.report(this.mode);
    this.wake();
  }

  /**
   * The hand let go. Held still for DRAG_STILL_MS or more first, it is not a
   * flick: the last move's speed is dropped (a zero move), so nothing coasts.
   */
  release(now: number): void {
    if (!this.state.dragging) return;
    const still = now - this.lastMoveAt;
    if (still >= DRAG_STILL_MS)
      this.state = dragMove(this.state, 0, still, now);
    this.state = dragEnd(this.state, now);
    this.wake();
  }

  /** Arrow keys: turn by `deltaRad` and hold the pose (robot-physics `nudge`). */
  nudge(deltaRad: number, now: number): void {
    this.state = nudge(this.state, deltaRad, now);
    this.report(this.mode);
    this.wake();
  }

  /** Home: end the hold so the robot eases back to its pose. */
  reset(): void {
    this.state = reset(this.state);
    this.wake();
  }

  /**
   * Step everything to the frame time `now` (ms). A gap longer than
   * MAX_STEP_MS means the scene slept (demand mode, a hidden tab): it counts
   * as one ordinary frame, so waking up never jumps.
   */
  advance(now: number): void {
    const gap = this.lastStepAt === null ? Infinity : now - this.lastStepAt;
    const dt = gap > MAX_STEP_MS ? FRAME_MS : Math.max(0, gap);
    this.lastStepAt = now;
    this.movedThisFrame = this.dragMoved;
    this.dragMoved = false;
    this.state = step(this.state, dt, now);
    this.head = stepHead(this.head, headTarget(this.gaze, this.state.yaw), dt);
  }

  /** Does the next frame differ from this one (apart from the breath)? */
  isMoving(now: number): boolean {
    const s = this.state;
    const headMoving = !headSettled(this.head, headTarget(this.gaze, s.yaw));
    // Held in the hand, the yaw changes only when the hand moves: a hand held
    // still draws nothing (each move wakes the scene for its frame).
    if (s.dragging) return this.movedThisFrame || headMoving;
    if (s.velocity !== 0 || headMoving) return true;
    // Held after a drag or a nudge: nothing changes until the hold ends.
    return now >= holdEndsAt(s) && !isSettled(s);
  }

  /** When a held pose starts easing back (ms), or null if nothing is held. */
  holdEnd(now: number): number | null {
    const end = holdEndsAt(this.state);
    return end > now && !isSettled(this.state) ? end : null;
  }

  /** The scene drew a frame in `mode`. */
  frameDrawn(mode: RenderMode): void {
    this.frames += 1;
    this.report(mode);
  }

  /** The scene stopped drawing (off-screen, hidden tab). */
  paused(): void {
    this.report("paused");
  }

  private report(mode: RenderMode): void {
    this.mode = mode;
    this.observer?.(this.snapshot());
  }

  private wake(): void {
    this.wakeScene?.();
  }
}
