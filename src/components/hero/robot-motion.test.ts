import { describe, expect, it, vi } from "vitest";

import { HOLD_MS } from "@/components/motion/robot-physics";

import {
  BREATH_MAX,
  BREATH_MIN,
  BREATH_PERIOD_MS,
  DRAG_STILL_MS,
  HEAD_MAX_PITCH,
  HEAD_MAX_YAW,
  NUDGE_RAD,
  RobotDriver,
  breath,
  formatYaw,
  headSettled,
  headTarget,
  stepHead,
  type RobotSnapshot,
} from "./robot-motion";

/** Advance a driver frame by frame at 60 fps until it stops moving. */
function runUntilSettled(driver: RobotDriver, from: number, limitMs = 20_000) {
  let now = from;
  while (now - from < limitMs) {
    now += 1000 / 60;
    driver.advance(now);
    if (!driver.isMoving(now)) return now;
  }
  throw new Error("never settled");
}

describe("headTarget", () => {
  it("looks straight ahead without a pointer", () => {
    expect(headTarget(null, 0.5)).toEqual({ yaw: 0, pitch: 0 });
  });

  it("turns towards the pointer within the neck's range", () => {
    expect(headTarget({ x: 0.5, y: 0.5 }, 0)).toEqual({
      yaw: 0.18,
      pitch: HEAD_MAX_PITCH / 2,
    });
    // far right and below: the neck stops at its limits
    expect(headTarget({ x: 5, y: 5 }, 0)).toEqual({
      yaw: HEAD_MAX_YAW,
      pitch: HEAD_MAX_PITCH,
    });
    expect(headTarget({ x: -1, y: -1 }, 0)).toEqual({
      yaw: -HEAD_MAX_YAW,
      pitch: -HEAD_MAX_PITCH,
    });
  });

  it("is relative to the body: a turned body leaves the head less to do", () => {
    // the body already follows the pointer by 0.11 rad
    expect(headTarget({ x: 1, y: 0 }, 0.11).yaw).toBeCloseTo(0.25);
    // dragged right round, the head turns back towards the visitor, at most the neck's range
    expect(headTarget({ x: 0, y: 0 }, 2).yaw).toBe(-HEAD_MAX_YAW);
    expect(headTarget({ x: 0, y: 0 }, -2).yaw).toBe(HEAD_MAX_YAW);
  });

  it("treats NaN as the centre", () => {
    expect(headTarget({ x: NaN, y: NaN }, 0)).toEqual({ yaw: 0, pitch: 0 });
  });
});

describe("stepHead", () => {
  const target = { yaw: 0.2, pitch: -0.1 };

  it("eases towards the target the same way at any frame rate", () => {
    let at60 = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 6; i++) at60 = stepHead(at60, target, 1000 / 60);
    let at30 = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 3; i++) at30 = stepHead(at30, target, 1000 / 30);
    expect(at30.yaw).toBeCloseTo(at60.yaw, 10);
    expect(at30.pitch).toBeCloseTo(at60.pitch, 10);
    expect(at60.yaw).toBeGreaterThan(0);
    expect(at60.yaw).toBeLessThan(0.2);
  });

  it("arrives exactly, and stays", () => {
    let head = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 200; i++) head = stepHead(head, target, 1000 / 60);
    expect(head).toEqual(target);
    expect(headSettled(head, target)).toBe(true);
    expect(stepHead(head, target, 16)).toEqual(target);
  });

  it("never advances more than one long step", () => {
    const once = stepHead({ yaw: 0, pitch: 0 }, target, 100);
    expect(stepHead({ yaw: 0, pitch: 0 }, target, 5000)).toEqual(once);
    expect(stepHead({ yaw: 0, pitch: 0 }, target, -5)).toEqual({
      yaw: 0,
      pitch: 0,
    });
  });
});

describe("breath", () => {
  it("pulses between 0.85 and 1.0 over 3.2 s", () => {
    expect(breath(0)).toBe(BREATH_MAX);
    expect(breath(BREATH_PERIOD_MS / 2)).toBeCloseTo(BREATH_MIN, 10);
    expect(breath(BREATH_PERIOD_MS)).toBeCloseTo(BREATH_MAX, 10);
    for (let t = 0; t < BREATH_PERIOD_MS; t += 37) {
      expect(breath(t)).toBeGreaterThanOrEqual(BREATH_MIN - 1e-12);
      expect(breath(t)).toBeLessThanOrEqual(BREATH_MAX + 1e-12);
    }
  });
});

describe("formatYaw", () => {
  it("rounds to two decimals and never shows -0.00", () => {
    expect(formatYaw(0.149)).toBe("0.15");
    expect(formatYaw(-0.3)).toBe("-0.30");
    expect(formatYaw(-0.001)).toBe("0.00");
    expect(formatYaw(0)).toBe("0.00");
  });
});

describe("RobotDriver", () => {
  it("starts at rest, and asks the scene for a frame on every input", () => {
    const driver = new RobotDriver();
    expect(driver.isMoving(0)).toBe(false);
    const wake = vi.fn();
    driver.attach(wake);
    driver.look(0.5, { x: 1, y: 0 });
    driver.grab(10);
    driver.drag(20, 16, 26);
    driver.release(40);
    driver.nudge(NUDGE_RAD, 50);
    driver.reset();
    driver.lookAway();
    expect(wake).toHaveBeenCalledTimes(7);
  });

  it("follows the pointer with body and head, then settles", () => {
    const driver = new RobotDriver();
    driver.look(0.5, { x: 1, y: 0.5 });
    expect(driver.isMoving(0)).toBe(true);
    runUntilSettled(driver, 0);
    expect(driver.state.yaw).toBeCloseTo(0.11, 3);
    expect(driver.head.yaw).toBeCloseTo(0.25, 3);
    expect(driver.head.pitch).toBeCloseTo(HEAD_MAX_PITCH / 2, 3);
  });

  it("holds a nudged pose without drawing, then eases back after the hold", () => {
    const driver = new RobotDriver();
    driver.nudge(NUDGE_RAD, 1000);
    expect(driver.state.yaw).toBeCloseTo(NUDGE_RAD);
    // the pose is held: identical frames, so the scene should sleep...
    driver.advance(1016);
    expect(driver.isMoving(1016)).toBe(false);
    // ...with one timer for the end of the hold
    expect(driver.holdEnd(1016)).toBe(1000 + HOLD_MS);
    // a frame during the hold changes nothing
    driver.advance(2000);
    expect(driver.state.yaw).toBeCloseTo(NUDGE_RAD);
    // the hold ends: it moves again, and returns to its pose
    expect(driver.isMoving(1000 + HOLD_MS)).toBe(true);
    driver.advance(1000 + HOLD_MS);
    const settledAt = runUntilSettled(driver, 1000 + HOLD_MS);
    expect(driver.state.yaw).toBeCloseTo(0, 3);
    expect(driver.holdEnd(settledAt)).toBeNull();
    // settles well within 4 s of the input
    expect(settledAt - 1000).toBeLessThan(4000);
  });

  it("does not jump when it wakes from a long sleep", () => {
    const driver = new RobotDriver();
    driver.advance(0);
    driver.look(0.5, null);
    // first frame after 10 s asleep: one ordinary 60 fps step, not 100 ms
    driver.advance(10_000);
    expect(driver.state.yaw).toBeCloseTo(0.11 * 0.08, 5);
  });

  it("drags, coasts and holds; release without a grab is ignored", () => {
    const driver = new RobotDriver();
    driver.release(0);
    expect(driver.state.lastDragAt).toBe(-Infinity);
    driver.grab(0);
    driver.drag(50, 16, 16);
    expect(driver.state.yaw).toBeCloseTo(0.4);
    driver.release(20);
    expect(driver.state.dragging).toBe(false);
    driver.advance(36);
    expect(driver.state.yaw).toBeGreaterThan(0.4); // coasting
    expect(driver.isMoving(36)).toBe(true);
  });

  it("a held drag draws only the frames after the hand moves", () => {
    const driver = new RobotDriver();
    const wake = vi.fn();
    driver.attach(wake);
    driver.grab(0);
    driver.advance(16);
    // grabbed, not moved: nothing changes, so no frame
    expect(driver.isMoving(16)).toBe(false);

    driver.drag(20, 16, 30);
    expect(wake).toHaveBeenCalledTimes(2); // grab, move
    driver.advance(33);
    expect(driver.isMoving(33)).toBe(true); // the frame showing the move
    driver.advance(50);
    expect(driver.isMoving(50)).toBe(false); // held still: sleep
    driver.advance(400);
    expect(driver.isMoving(400)).toBe(false);
    expect(driver.state.dragging).toBe(true);
  });

  it("letting go after holding still does not fling; a flick still coasts", () => {
    const held = new RobotDriver();
    held.grab(0);
    held.drag(50, 16, 16);
    held.release(16 + DRAG_STILL_MS);
    expect(held.state.velocity).toBe(0);
    const yaw = held.state.yaw;
    held.advance(200);
    held.advance(216);
    expect(held.state.yaw).toBeCloseTo(yaw, 10);

    const flick = new RobotDriver();
    flick.grab(0);
    flick.drag(50, 16, 16);
    flick.release(30);
    expect(flick.state.velocity).toBeGreaterThan(1);
  });

  it("mirrors state to an observer: yaw on input, mode and frames per drawn frame", () => {
    const driver = new RobotDriver();
    const seen: RobotSnapshot[] = [];
    driver.observe((s) => seen.push(s));
    expect(seen.at(-1)).toEqual({ yaw: 0, mode: "paused", frames: 0 });
    const detach = driver.attach(() => {});
    driver.nudge(-NUDGE_RAD, 0);
    expect(seen.at(-1)?.yaw).toBeCloseTo(-NUDGE_RAD);
    driver.frameDrawn("moving");
    driver.frameDrawn("idle");
    expect(seen.at(-1)).toMatchObject({ mode: "idle", frames: 2 });
    driver.paused();
    expect(seen.at(-1)?.mode).toBe("paused");
    detach();
    expect(driver.attached).toBe(false);
    expect(seen.at(-1)).toMatchObject({ mode: "paused", frames: 0 });
  });

  it("without ambient motion it ignores the pointer, back at its pose; keys still turn it", () => {
    const driver = new RobotDriver();
    const wake = vi.fn();
    driver.attach(wake);
    driver.look(0.5, { x: 1, y: 0 });
    expect(driver.state.followTarget).toBeCloseTo(0.11);

    driver.setAmbient(false);
    expect(driver.state.followTarget).toBe(0);
    expect(driver.gaze).toBeNull();
    wake.mockClear();
    driver.look(0.5, { x: 1, y: 0 });
    driver.lookAway();
    expect(wake).not.toHaveBeenCalled();
    expect(driver.state.followTarget).toBe(0);
    driver.setAmbient(false); // already off: nothing to do
    expect(wake).not.toHaveBeenCalled();

    driver.nudge(NUDGE_RAD, 0);
    expect(driver.state.yaw).toBeCloseTo(NUDGE_RAD);
    expect(wake).toHaveBeenCalledTimes(1);
  });

  it("a stale detach does not unhook a newer scene", () => {
    const driver = new RobotDriver();
    const first = driver.attach(() => {});
    const wake = vi.fn();
    driver.attach(wake);
    first();
    expect(driver.attached).toBe(true);
    driver.reset();
    expect(wake).toHaveBeenCalledTimes(1);
  });
});
