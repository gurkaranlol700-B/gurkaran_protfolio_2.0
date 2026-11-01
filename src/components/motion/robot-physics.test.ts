import { describe, expect, it } from "vitest";

import {
  HOLD_MS,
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
} from "./robot-physics";

const FRAME = 1000 / 60;

/** A robot at rest with the given fields overridden. */
function at(fields: Partial<RobotState>): RobotState {
  return { ...createRobotState(), ...fields };
}

/** Step at 60 fps from `from` (ms) for `durationMs`, returning every state. */
function run(state: RobotState, from: number, durationMs: number) {
  const states: RobotState[] = [];
  let s = state;
  const frames = Math.round(durationMs / FRAME);
  for (let i = 1; i <= frames; i += 1) {
    s = step(s, FRAME, from + i * FRAME);
    states.push(s);
  }
  return states;
}

describe("createRobotState", () => {
  it("starts facing forward, still, not dragging, never dragged", () => {
    expect(createRobotState()).toEqual({
      yaw: 0,
      velocity: 0,
      dragging: false,
      lastDragAt: -Infinity,
      followTarget: 0,
    });
  });

  it("returns a fresh object each time", () => {
    expect(createRobotState()).not.toBe(createRobotState());
  });
});

describe("pointerFollow", () => {
  it("maps the pointer across the stage to ±0.11 rad", () => {
    const s = createRobotState();
    expect(pointerFollow(s, 0).followTarget).toBe(0);
    expect(pointerFollow(s, 0.5).followTarget).toBeCloseTo(0.11, 10);
    expect(pointerFollow(s, -0.5).followTarget).toBeCloseTo(-0.11, 10);
    expect(pointerFollow(s, 0.25).followTarget).toBeCloseTo(0.055, 10);
  });

  it("clamps a pointer outside the stage to the edge of the range", () => {
    const s = createRobotState();
    expect(pointerFollow(s, 2).followTarget).toBeCloseTo(0.11, 10);
    expect(pointerFollow(s, -3).followTarget).toBeCloseTo(-0.11, 10);
    expect(pointerFollow(s, Infinity).followTarget).toBeCloseTo(0.11, 10);
  });

  it("treats a NaN pointer as centred instead of poisoning the yaw", () => {
    expect(pointerFollow(createRobotState(), Number.NaN).followTarget).toBe(0);
  });

  it("never counts hover as a drag", () => {
    const s = pointerFollow(createRobotState(), 0.4);
    expect(s.dragging).toBe(false);
    expect(s.lastDragAt).toBe(-Infinity);
    expect(s.yaw).toBe(0);
    expect(s.velocity).toBe(0);
  });

  it("does not mutate its input", () => {
    const s = Object.freeze(createRobotState());
    const next = pointerFollow(s, 0.3);
    expect(next).not.toBe(s);
    expect(s.followTarget).toBe(0);
  });
});

describe("drag", () => {
  it("dragStart grabs the robot and kills any spin", () => {
    const s = dragStart(at({ velocity: 3 }), 100);
    expect(s.dragging).toBe(true);
    expect(s.velocity).toBe(0);
  });

  it("accumulates 0.008 rad per px: 100 px turns the robot 0.8 rad", () => {
    let s = dragStart(createRobotState(), 0);
    for (let i = 1; i <= 4; i += 1) s = dragMove(s, 25, FRAME, i * FRAME);
    expect(s.yaw).toBeCloseTo(0.8, 10);
    s = dragMove(s, -50, FRAME, 5 * FRAME);
    expect(s.yaw).toBeCloseTo(0.4, 10);
  });

  it("measures velocity as the move's turn over its duration", () => {
    const s = dragMove(dragStart(createRobotState(), 0), 10, 20, 20);
    // 10 px * 0.008 = 0.08 rad in 20 ms = 4 rad/s.
    expect(s.velocity).toBeCloseTo(4, 10);
  });

  it("keeps the previous velocity when the move has no duration", () => {
    let s = dragMove(dragStart(createRobotState(), 0), 10, 20, 20);
    s = dragMove(s, 10, 0, 20);
    expect(s.velocity).toBeCloseTo(4, 10);
    expect(s.yaw).toBeCloseTo(0.16, 10);
    s = dragMove(s, 10, -5, 20);
    expect(s.velocity).toBeCloseTo(4, 10);
  });

  it("stamps lastDragAt on every move and on release", () => {
    let s = dragStart(createRobotState(), 1000);
    s = dragMove(s, 5, FRAME, 1016);
    expect(s.lastDragAt).toBe(1016);
    s = dragEnd(s, 1100);
    expect(s.lastDragAt).toBe(1100);
  });

  it("dragEnd lets go but keeps the velocity for inertia", () => {
    const moved = dragMove(dragStart(createRobotState(), 0), 10, 20, 20);
    const s = dragEnd(moved, 30);
    expect(s.dragging).toBe(false);
    expect(s.velocity).toBeCloseTo(4, 10);
  });

  it("never mutates its input", () => {
    const s0 = Object.freeze(createRobotState());
    const s1 = Object.freeze(dragStart(s0, 0));
    const s2 = Object.freeze(dragMove(s1, 10, 20, 20));
    const s3 = dragEnd(s2, 30);
    expect(s0.dragging).toBe(false);
    expect(s1.yaw).toBe(0);
    expect(s2.dragging).toBe(true);
    expect(s3).not.toBe(s2);
  });
});

describe("step", () => {
  it("leaves a dragged robot exactly where the hand holds it", () => {
    const held = dragMove(dragStart(createRobotState(), 0), 50, 20, 20);
    const grabbed = pointerFollow(held, 0.5);
    const next = step(grabbed, FRAME, 5000);
    expect(next).toEqual(grabbed);
    expect(next).not.toBe(grabbed);
  });

  it("coasts after release: velocity decays monotonically, yaw keeps going, then both stop", () => {
    let s = dragStart(createRobotState(), 0);
    s = dragMove(s, 10, FRAME, FRAME); // 4.8 rad/s flick: stops after ~2.1 s
    s = dragEnd(s, FRAME);
    const states = run(s, FRAME, 2400); // inside the 2.5 s hold
    let prev = s;
    let stoppedAt = -1;
    states.forEach((next, i) => {
      expect(Math.abs(next.velocity)).toBeLessThanOrEqual(
        Math.abs(prev.velocity)
      );
      expect(next.yaw).toBeGreaterThanOrEqual(prev.yaw);
      if (prev.velocity !== 0) {
        expect(Math.abs(next.velocity)).toBeLessThan(Math.abs(prev.velocity));
      } else {
        expect(next.yaw).toBe(prev.yaw);
      }
      if (next.velocity === 0 && stoppedAt < 0) stoppedAt = i;
      prev = next;
    });
    expect(stoppedAt).toBeGreaterThan(0);
    expect(states.at(-1)!.velocity).toBe(0);
    expect(states.at(-1)!.yaw).toBeGreaterThan(s.yaw);
  });

  // Replaces "integrates yaw by velocity·dt" (explicit Euler, yaw 0.2 here):
  // the fix wave (§5 ii) requires exact exponential integration instead.
  it("integrates inertia exactly: yaw += v·(1 − e^(−4·dt))/4, v *= e^(−4·dt)", () => {
    const s = step(at({ velocity: 2, lastDragAt: 0 }), 100, 100);
    expect(s.yaw).toBeCloseTo((2 * (1 - Math.exp(-0.4))) / 4, 12);
    expect(s.velocity).toBeCloseTo(2 * Math.exp(-0.4), 12);
  });

  it("coasts the same distance at any frame rate", () => {
    const start = at({ velocity: 3, lastDragAt: 0 });
    /** One second of coasting (inside the hold) at `fps`. */
    const coast = (fps: number) => {
      let s = start;
      const dt = 1000 / fps;
      for (let i = 1; i <= fps; i += 1) s = step(s, dt, i * dt);
      return s;
    };
    const exact = (3 * (1 - Math.exp(-4))) / 4;
    for (const fps of [30, 60, 120, 240]) {
      expect(coast(fps).yaw, `${fps} fps`).toBeCloseTo(exact, 9);
      expect(coast(fps).velocity, `${fps} fps`).toBeCloseTo(
        3 * Math.exp(-4),
        9
      );
    }
  });

  it("coasts v0/4 in all before it stops", () => {
    const s = run(at({ velocity: 3, lastDragAt: 0 }), 0, 2400).at(-1)!;
    expect(s.velocity).toBe(0);
    // what is left below the 0.001 rad/s stop is at most 0.001/4 rad
    expect(Math.abs(s.yaw - 0.75)).toBeLessThan(0.001 / 4 + 1e-9);
  });

  it("snaps a crawl below 0.001 rad/s to a stop", () => {
    const s = step(at({ velocity: 0.00105, lastDragAt: 0 }), FRAME, 100);
    expect(s.velocity).toBe(0);
    const neg = step(at({ velocity: -0.00105, lastDragAt: 0 }), FRAME, 100);
    expect(neg.velocity).toBe(0);
  });

  it("holds the dragged pose for 2.5 s after release, then returns to the follow target", () => {
    let s = pointerFollow(createRobotState(), 0.5);
    s = dragStart(s, 0);
    s = dragMove(s, 100, 0, 500); // no duration: no flick, pure pose
    s = dragEnd(s, 1000);
    expect(s.velocity).toBe(0);

    const held = step(step(s, FRAME, 1000 + FRAME), 2400, 3499);
    expect(held.yaw).toBeCloseTo(0.8, 10);

    const releasing = step(held, FRAME, 3500);
    expect(releasing.yaw).toBeLessThan(0.8);
    expect(releasing.yaw).toBeGreaterThan(0.11);

    const states = run(releasing, 3500, 3000);
    const end = states.at(-1)!;
    expect(end.yaw).toBeCloseTo(0.11, 3);
    expect(isSettled(end)).toBe(true);
  });

  it("follows the pointer target when no drag has happened", () => {
    const s = pointerFollow(createRobotState(), -0.5);
    const next = step(s, FRAME, 0);
    expect(next.yaw).toBeCloseTo(-0.11 * 0.08, 6);
  });

  it("eases frame-rate independently: one 33.333 ms step ≈ two 16.667 ms steps", () => {
    const s = at({ yaw: 0.7, followTarget: -0.1 });
    const one = step(s, 33.333, 33.333);
    const two = step(step(s, 16.667, 16.667), 16.667, 33.334);
    expect(Math.abs(one.yaw - two.yaw)).toBeLessThan(1e-3);
    // and both are a real move towards the target, not a no-op
    expect(one.yaw).toBeLessThan(0.7);
  });

  it("does nothing for a zero or negative time step", () => {
    const s = at({ yaw: 0.4, followTarget: 0, velocity: 0 });
    expect(step(s, 0, 100).yaw).toBe(0.4);
    expect(step(s, -16, 100).yaw).toBe(0.4);
  });

  it("never mutates its input", () => {
    const s = Object.freeze(at({ yaw: 0.5, velocity: 1, lastDragAt: 0 }));
    const next = step(s, FRAME, 10_000);
    expect(next).not.toBe(s);
    expect(s.yaw).toBe(0.5);
    expect(s.velocity).toBe(1);
  });

  it("has no idle spin: a settled robot stays settled", () => {
    const states = run(createRobotState(), 0, 5000);
    states.forEach((s) => {
      expect(s.yaw).toBe(0);
      expect(s.velocity).toBe(0);
    });
  });
});

describe("step: long frames (a demand-mode sleep, a hidden tab)", () => {
  it("advances at most 100 ms per step", () => {
    expect(MAX_STEP_MS).toBe(100);
    const coasting = at({ velocity: 3, lastDragAt: 0 });
    expect(step(coasting, 5000, 200)).toEqual(step(coasting, 100, 200));
  });

  it("does not fling a coasting robot after a long gap", () => {
    const s = step(at({ velocity: 3, lastDragAt: 0 }), 10_000, 200);
    expect(s.yaw).toBeCloseTo((3 * (1 - Math.exp(-0.4))) / 4, 12);
    expect(s.velocity).toBeGreaterThan(2);
  });

  it("does not snap a following robot to its target after a long gap", () => {
    const following = at({ yaw: 0.7, followTarget: -0.1 });
    const after = step(following, 60_000, 60_000);
    expect(after).toEqual(step(following, 100, 60_000));
    expect(after.yaw).toBeGreaterThan(0.3); // still easing, not at -0.1
  });
});

describe("angles", () => {
  it("wrapAngle maps any angle into (−π, π]", () => {
    expect(wrapAngle(0)).toBe(0);
    expect(wrapAngle(Math.PI)).toBe(Math.PI);
    expect(wrapAngle(-Math.PI)).toBe(Math.PI);
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI, 12);
    expect(wrapAngle(4)).toBeCloseTo(4 - 2 * Math.PI, 12);
    expect(wrapAngle(-4)).toBeCloseTo(2 * Math.PI - 4, 12);
    expect(wrapAngle(20 * Math.PI + 0.5)).toBeCloseTo(0.5, 9);
    for (let a = -50; a <= 50; a += 0.37) {
      const w = wrapAngle(a);
      expect(w).toBeGreaterThan(-Math.PI);
      expect(w).toBeLessThanOrEqual(Math.PI);
      expect(Math.cos(w)).toBeCloseTo(Math.cos(a), 9);
      expect(Math.sin(w)).toBeCloseTo(Math.sin(a), 9);
    }
  });

  it("wraps the yaw after drag moves", () => {
    let s = dragStart(createRobotState(), 0);
    s = dragMove(s, 500, 0, 10); // 4 rad
    expect(s.yaw).toBeCloseTo(4 - 2 * Math.PI, 12);
    s = dragMove(s, -1000, 0, 20); // a further -8 rad
    expect(s.yaw).toBeCloseTo(wrapAngle(-4), 12);
  });

  it("keeps a coasting yaw wrapped", () => {
    const s = step(at({ yaw: 3.1, velocity: 4, lastDragAt: 0 }), 100, 100);
    expect(s.yaw).toBeCloseTo(
      wrapAngle(3.1 + (4 * (1 - Math.exp(-0.4))) / 4),
      12
    );
  });

  it("after ten full turns, returns to the pose by the short way (under half a turn)", () => {
    let s = pointerFollow(createRobotState(), 0);
    s = dragStart(s, 0);
    s = dragMove(s, (20 * Math.PI + 0.5) / 0.008, 0, 100);
    s = dragEnd(s, 100);
    let travel = 0;
    let prev = s;
    for (const next of run(s, 100 + HOLD_MS, 4000)) {
      travel += Math.abs(wrapAngle(next.yaw - prev.yaw));
      prev = next;
    }
    expect(travel).toBeCloseTo(0.5, 2);
    expect(isSettled(prev)).toBe(true);
  });

  it("eases across ±π the short way", () => {
    // at 3.1 rad facing a target of -0.11: forwards through π is 3.07 rad,
    // backwards through 0 is 3.21 rad
    const s = at({ yaw: 3.1, followTarget: -0.11, lastDragAt: -Infinity });
    const next = step(s, 1000 / 60, 0);
    expect(wrapAngle(next.yaw - s.yaw)).toBeCloseTo(
      wrapAngle(-0.11 - 3.1) * 0.08,
      9
    );
    expect(wrapAngle(next.yaw - s.yaw)).toBeGreaterThan(0);
    const end = run(next, 0, 4000).at(-1)!;
    expect(end.yaw).toBeCloseTo(-0.11, 3);
    expect(isSettled(end)).toBe(true);
  });

  it("isSettled compares angles, not raw numbers", () => {
    expect(
      isSettled(at({ yaw: Math.PI, followTarget: -Math.PI + 0.0001 }))
    ).toBe(true);
  });
});

describe("keyboard: nudge, reset, holdEndsAt", () => {
  it("nudge turns the robot like a drag step: yaw moves, the hold restarts, no velocity", () => {
    const s = nudge(
      at({ yaw: 0.2, velocity: 2, followTarget: 0.11 }),
      0.3,
      1000
    );
    expect(s.yaw).toBeCloseTo(0.5, 12);
    expect(s.velocity).toBe(0);
    expect(s.lastDragAt).toBe(1000);
    expect(s.dragging).toBe(false);
    // held for 2.5 s like a dragged pose, then it follows again
    expect(step(s, FRAME, 1000 + HOLD_MS - 1).yaw).toBeCloseTo(0.5, 12);
    expect(step(s, FRAME, 1000 + HOLD_MS).yaw).toBeLessThan(0.5);
  });

  it("nudge wraps the yaw (π stays π, −π becomes π)", () => {
    expect(nudge(createRobotState(), Math.PI, 0).yaw).toBe(Math.PI);
    expect(nudge(createRobotState(), -Math.PI, 0).yaw).toBe(Math.PI);
    expect(nudge(at({ yaw: 3 }), 0.5, 0).yaw).toBeCloseTo(
      3.5 - 2 * Math.PI,
      12
    );
  });

  it("nudge never mutates its input", () => {
    const s = Object.freeze(createRobotState());
    const next = nudge(s, 0.2, 10);
    expect(next).not.toBe(s);
    expect(s.yaw).toBe(0);
    expect(s.lastDragAt).toBe(-Infinity);
  });

  it("reset ends the hold so follow resumes at once", () => {
    const nudged = nudge(pointerFollow(createRobotState(), 0.5), 0.8, 1000);
    const s = reset(nudged);
    expect(s.lastDragAt).toBe(-Infinity);
    expect(s.velocity).toBe(0);
    expect(s.yaw).toBeCloseTo(0.8, 12); // it eases back, it does not jump
    expect(s.followTarget).toBeCloseTo(0.11, 12);
    const next = step(s, FRAME, 1000 + FRAME);
    expect(next.yaw).toBeLessThan(0.8);
    expect(next.yaw).toBeGreaterThan(0.11);
  });

  it("reset also stops a coast and lets go of a drag", () => {
    const s = reset(at({ velocity: 3, dragging: true, lastDragAt: 5 }));
    expect(s).toEqual(at({ velocity: 0, dragging: false }));
  });

  it("holdEndsAt is lastDragAt + 2.5 s, so a demand-mode scene can schedule one wake-up", () => {
    expect(holdEndsAt(createRobotState())).toBe(-Infinity);
    let s = dragStart(pointerFollow(createRobotState(), 0.5), 0);
    s = dragMove(s, 50, 0, 400);
    s = dragEnd(s, 1000);
    expect(holdEndsAt(s)).toBe(1000 + HOLD_MS);
    expect(holdEndsAt(nudge(s, 0.1, 4000))).toBe(4000 + HOLD_MS);
    // the first step at or after holdEndsAt is the first one that moves
    expect(step(s, FRAME, holdEndsAt(s) - 1).yaw).toBe(s.yaw);
    expect(step(s, FRAME, holdEndsAt(s)).yaw).toBeLessThan(s.yaw);
  });
});

describe("isSettled", () => {
  it.each<[string, Partial<RobotState>, boolean]>([
    ["at rest on target", {}, true],
    ["resting on a non-zero target", { yaw: 0.11, followTarget: 0.11 }, true],
    ["just inside the yaw tolerance", { yaw: 0.0004 }, true],
    ["just inside the velocity tolerance", { velocity: 0.0009 }, true],
    ["being dragged", { dragging: true }, false],
    ["still coasting", { velocity: 0.001 }, false],
    ["coasting backwards", { velocity: -0.5 }, false],
    ["off target", { yaw: 0.0005 }, false],
    ["off target the other way", { yaw: -0.2 }, false],
  ])("%s → %s", (_label, fields, expected) => {
    expect(isSettled(at(fields))).toBe(expected);
  });
});
