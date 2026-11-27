import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createRobotState,
  dragMove,
  dragStart,
  HOLD_MS,
  nudge,
  reset,
  step,
} from "@/components/motion/robot-physics";

import {
  attachTurntablePointer,
  cameraFor,
  CAMERA_DISTANCE,
  CLIP_AWAKE_MS,
  clipStep,
  FIT_DIAMETER,
  FIT_HEIGHT,
  fitBounds,
  KEY_STEP_RAD,
  nextFrameRequest,
  turntableKeyAction,
} from "./ModelStageMotion";

describe("turntableKeyAction", () => {
  it("turns with the left and right arrows, right bringing the right side forward", () => {
    expect(turntableKeyAction("ArrowRight")).toEqual({
      type: "nudge",
      delta: KEY_STEP_RAD,
    });
    expect(turntableKeyAction("ArrowLeft")).toEqual({
      type: "nudge",
      delta: -KEY_STEP_RAD,
    });
    expect(KEY_STEP_RAD).toBeCloseTo(Math.PI / 12);
  });

  it("resets on Home and Escape", () => {
    expect(turntableKeyAction("Home")).toEqual({ type: "reset" });
    expect(turntableKeyAction("Escape")).toEqual({ type: "reset" });
  });

  it("leaves every other key alone (Tab, scrolling keys, letters)", () => {
    for (const key of ["Tab", "ArrowUp", "ArrowDown", " ", "End", "a", "Enter"])
      expect(turntableKeyAction(key)).toBeNull();
  });
});

function pointer(
  type: string,
  init: {
    pointerId?: number;
    clientX?: number;
    button?: number;
    pointerType?: string;
  } = {}
): Event {
  // jsdom has no PointerEvent constructor: a MouseEvent carrying the fields.
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: init.clientX ?? 0,
    button: init.button ?? 0,
  });
  Object.assign(event, {
    pointerId: init.pointerId ?? 1,
    pointerType: init.pointerType ?? "mouse",
  });
  return event;
}

describe("attachTurntablePointer", () => {
  afterEach(() => vi.restoreAllMocks());

  function setup() {
    const el = document.createElement("canvas");
    const calls: Array<[string, ...number[]]> = [];
    let now = 1000;
    const detach = attachTurntablePointer(
      el,
      {
        press: (t) => calls.push(["press", t]),
        drag: (dx, dt, t) => calls.push(["drag", dx, dt, t]),
        release: (t) => calls.push(["release", t]),
      },
      () => now
    );
    return {
      el,
      calls,
      detach,
      tick: (ms: number) => {
        now += ms;
      },
    };
  }

  it("reports a press, horizontal moves with their timing, and the release", () => {
    const { el, calls, tick } = setup();
    el.dispatchEvent(pointer("pointerdown", { clientX: 100 }));
    tick(16);
    el.dispatchEvent(pointer("pointermove", { clientX: 130 }));
    tick(16);
    el.dispatchEvent(pointer("pointermove", { clientX: 120 }));
    tick(5);
    el.dispatchEvent(pointer("pointerup", { clientX: 120 }));
    expect(calls).toEqual([
      ["press", 1000],
      ["drag", 30, 16, 1016],
      ["drag", -10, 16, 1032],
      ["release", 1037],
    ]);
  });

  it("follows one pointer only and ignores secondary mouse buttons", () => {
    const { el, calls } = setup();
    el.dispatchEvent(pointer("pointerdown", { button: 2 }));
    expect(calls).toEqual([]);
    el.dispatchEvent(pointer("pointerdown", { pointerId: 1, clientX: 0 }));
    el.dispatchEvent(pointer("pointerdown", { pointerId: 2, clientX: 50 }));
    el.dispatchEvent(pointer("pointermove", { pointerId: 2, clientX: 90 }));
    el.dispatchEvent(pointer("pointerup", { pointerId: 2 }));
    expect(calls.map(([name]) => name)).toEqual(["press"]);
  });

  it("treats a cancel (the page took over to scroll) as a release", () => {
    const { el, calls } = setup();
    el.dispatchEvent(pointer("pointerdown", { pointerType: "touch" }));
    el.dispatchEvent(pointer("pointercancel", { pointerType: "touch" }));
    expect(calls.map(([name]) => name)).toEqual(["press", "release"]);
  });

  it("leaves vertical swipes to the page, shows a grab cursor, and cleans up", () => {
    const { el, calls, detach } = setup();
    expect(el.style.touchAction).toBe("pan-y");
    expect(el.style.cursor).toBe("grab");
    el.dispatchEvent(pointer("pointerdown"));
    expect(el.style.cursor).toBe("grabbing");
    el.dispatchEvent(pointer("pointerup"));
    expect(el.style.cursor).toBe("grab");

    detach();
    expect(el.style.touchAction).toBe("");
    expect(el.style.cursor).toBe("");
    el.dispatchEvent(pointer("pointerdown"));
    expect(calls).toHaveLength(2);
  });
});

describe("nextFrameRequest", () => {
  it("sleeps when the model rests on its pose", () => {
    expect(nextFrameRequest(createRobotState(), 0)).toEqual({ type: "sleep" });
  });

  it("sleeps through a hold and wakes when it ends", () => {
    const held = nudge(createRobotState(), 0.5, 1000);
    expect(nextFrameRequest(held, 1200)).toEqual({
      type: "wake",
      at: 1000 + HOLD_MS,
    });
  });

  it("draws frames while a flick coasts and while it eases back", () => {
    let s = dragStart(createRobotState(), 0);
    s = dragMove(s, 40, 16, 16);
    s = { ...s, dragging: false };
    expect(nextFrameRequest(s, 20)).toEqual({ type: "frame" });

    const easing = nudge(createRobotState(), 0.5, 0);
    expect(nextFrameRequest(easing, HOLD_MS + 1)).toEqual({ type: "frame" });
  });

  it("leaves drawing to the pointer while a drag is held", () => {
    const s = dragMove(dragStart(createRobotState(), 0), 40, 16, 16);
    expect(nextFrameRequest(s, 20)).toEqual({ type: "sleep" });
  });

  it("comes back to rest: stepping after a nudge ends in sleep", () => {
    let s = nudge(createRobotState(), 1, 0);
    let now = HOLD_MS;
    for (
      let i = 0;
      i < 600 && nextFrameRequest(s, now).type !== "sleep";
      i += 1
    ) {
      now += 16;
      s = step(s, 16, now);
    }
    expect(nextFrameRequest(s, now)).toEqual({ type: "sleep" });
    expect(Math.abs(s.yaw)).toBeLessThan(0.001);
    expect(nextFrameRequest(reset(nudge(s, 1, now)), now).type).toBe("frame");
  });
});

describe("fitBounds", () => {
  it("fits a tall model by its height and stands it centred on the origin", () => {
    // a 1.77 m robot, standing on y = 0, slightly off the axis
    const fit = fitBounds({ min: [-0.4, 0, -0.25], max: [0.4, 1.77, 0.12] });
    expect(fit.scale).toBeCloseTo(FIT_HEIGHT / 1.77);
    expect(fit.bottom).toBeCloseTo(-FIT_HEIGHT / 2);
    expect(fit.offset[0]).toBeCloseTo(0);
    expect(fit.offset[1]).toBeCloseTo((-1.77 / 2) * fit.scale);
    expect(fit.offset[2]).toBeCloseTo(0.065 * fit.scale);
  });

  it("fits a long model by its turning diameter, so no turn leaves the frame", () => {
    // a 1.8 x 1.2 x 1.1 chest: the diagonal of its footprint limits it
    const fit = fitBounds({ min: [-0.9, -0.6, -0.55], max: [0.9, 0.6, 0.55] });
    const turning = Math.hypot(0.9, 0.55);
    expect(fit.scale).toBeCloseTo(FIT_DIAMETER / (2 * turning));
    expect(fit.radius * 2).toBeCloseTo(FIT_DIAMETER);
    expect(1.2 * fit.scale).toBeLessThan(FIT_HEIGHT);
  });

  it("is unit-free: the same shape in millimetres fits the same", () => {
    const m = fitBounds({ min: [-1, 0, -1], max: [1, 3, 1] });
    const mm = fitBounds({ min: [-1000, 0, -1000], max: [1000, 3000, 1000] });
    expect(mm.bottom).toBeCloseTo(m.bottom);
    expect(mm.radius).toBeCloseTo(m.radius);
    expect(mm.scale * 1000).toBeCloseTo(m.scale);
  });

  it("scales the framing by `fill`", () => {
    const box = { min: [-1, -1, -1], max: [1, 1, 1] } as const;
    const base = fitBounds({ min: [...box.min], max: [...box.max] });
    const big = fitBounds({ min: [...box.min], max: [...box.max] }, 1.2);
    expect(big.scale).toBeCloseTo(base.scale * 1.2);
  });

  it("copes with flat models and rejects broken bounds", () => {
    expect(fitBounds({ min: [-1, 0, -1], max: [1, 0, 1] }).bottom).toBeCloseTo(
      0
    );
    expect(fitBounds({ min: [0, 0, 0], max: [0, 0, 0] }).scale).toBe(1);
    expect(() => fitBounds({ min: [1, 0, 0], max: [0, 1, 1] })).toThrow(
      RangeError
    );
    expect(() => fitBounds({ min: [0, 0, 0], max: [Infinity, 1, 1] })).toThrow(
      RangeError
    );
  });
});

describe("cameraFor", () => {
  it("keeps the kit's camera distance at any elevation", () => {
    for (const e of [0, 5, 20, 45]) {
      const [x, y, z] = cameraFor(e);
      expect(x).toBe(0);
      expect(Math.hypot(y, z)).toBeCloseTo(CAMERA_DISTANCE);
      expect(Math.atan2(y, z) * (180 / Math.PI)).toBeCloseTo(e);
    }
  });
});

describe("clipStep", () => {
  const awakeUntil = 10_000;

  it("keeps playing while awake, even across a loop", () => {
    expect(clipStep({ now: 9_999, awakeUntil, time: 3, prevTime: 2 })).toBe(
      "play"
    );
    expect(
      clipStep({ now: 5_000, awakeUntil, time: 0.02, prevTime: 3.9 })
    ).toBe("play");
  });

  it("keeps playing after the awake time until the loop comes round", () => {
    expect(clipStep({ now: 10_000, awakeUntil, time: 2, prevTime: 1.98 })).toBe(
      "play"
    );
  });

  it("parks on the first frame once the loop wraps after the awake time", () => {
    expect(
      clipStep({ now: 10_016, awakeUntil, time: 0.015, prevTime: 3.95 })
    ).toBe("park");
  });

  it("stays awake long enough to see a few seconds of the clip", () => {
    expect(CLIP_AWAKE_MS).toBeGreaterThanOrEqual(4_000);
    expect(CLIP_AWAKE_MS).toBeLessThanOrEqual(10_000);
  });
});
