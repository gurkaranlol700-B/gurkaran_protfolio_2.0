import { describe, expect, it, vi } from "vitest";

import { SMEAR_EASE_S, SMEAR_FULL_SPEED, SMEAR_IDLE_S } from "./timeline-math";
import { createVelocitySmear } from "./velocity-smear";

/** A stand-in for gsap's quickTo / delayedCall that records every call. */
function fakeGsap() {
  const calls: { target: unknown; property: string; value: number }[] = [];
  const quickTo = vi.fn(
    (target: unknown, property: string, vars?: Record<string, unknown>) => {
      void vars;
      return (value: number) => {
        calls.push({ target, property, value });
      };
    }
  );
  let idleCallback: (() => void) | null = null;
  const idle = {
    restart: vi.fn(() => idle),
    pause: vi.fn(() => idle),
  };
  const delayedCall = vi.fn((delay: number, callback: () => void) => {
    void delay;
    idleCallback = callback;
    return idle;
  });
  return {
    gsap: { quickTo, delayedCall } as never,
    quickTo,
    delayedCall,
    idle,
    calls,
    fireIdle: () => idleCallback?.(),
    last: (property: string, target?: unknown) =>
      calls
        .filter(
          (c) =>
            c.property === property &&
            (target === undefined || c.target === target)
        )
        .at(-1)?.value,
  };
}

function targets() {
  const skew = document.createElement("div");
  const red = [document.createElement("span"), document.createElement("span")];
  const blue = [document.createElement("span"), document.createElement("span")];
  return { skew, red, blue };
}

describe("createVelocitySmear", () => {
  it("drives the skew, both copies' x and their opacity through quickTo over 0.3s", () => {
    const fake = fakeGsap();
    const t = targets();
    createVelocitySmear(fake.gsap, t);

    expect(fake.quickTo).toHaveBeenCalledTimes(4);
    const props = fake.quickTo.mock.calls.map(([, property]) => property);
    expect(props).toEqual(["skewX", "x", "x", "opacity"]);
    expect(fake.quickTo.mock.calls[0][0]).toBe(t.skew);
    expect(fake.quickTo.mock.calls[1][0]).toEqual(t.red);
    expect(fake.quickTo.mock.calls[2][0]).toEqual(t.blue);
    expect(fake.quickTo.mock.calls[3][0]).toEqual([...t.red, ...t.blue]);
    for (const [, , vars] of fake.quickTo.mock.calls) {
      expect(vars).toMatchObject({ duration: SMEAR_EASE_S });
    }
    expect(fake.delayedCall).toHaveBeenCalledWith(
      SMEAR_IDLE_S,
      expect.any(Function)
    );
    // the idle timer waits for the first update
    expect(fake.idle.pause).toHaveBeenCalled();
  });

  it("smears in proportion to the speed, within 6deg and 3px", () => {
    const fake = fakeGsap();
    const t = targets();
    const smear = createVelocitySmear(fake.gsap, t);

    smear.update(SMEAR_FULL_SPEED / 2);
    expect(fake.last("skewX")).toBe(3);
    expect(fake.calls.filter((c) => c.property === "x")).toEqual([
      { target: [...t.red], property: "x", value: 1.5 },
      { target: [...t.blue], property: "x", value: -1.5 },
    ]);
    expect(fake.last("opacity")).toBe(0.5);

    smear.update(-SMEAR_FULL_SPEED * 50);
    expect(fake.last("skewX")).toBe(-6);
    expect(fake.calls.at(-3)?.value).toBe(-3); // red
    expect(fake.calls.at(-2)?.value).toBe(3); // blue
    expect(fake.last("opacity")).toBe(1);
  });

  it("restarts the idle timer on every update, which eases back to rest", () => {
    const fake = fakeGsap();
    const smear = createVelocitySmear(fake.gsap, targets());

    smear.update(SMEAR_FULL_SPEED);
    smear.update(SMEAR_FULL_SPEED);
    expect(fake.idle.restart).toHaveBeenCalledTimes(2);
    expect(fake.idle.restart).toHaveBeenLastCalledWith(true);

    fake.fireIdle();
    expect(fake.last("skewX")).toBe(0);
    expect(fake.last("opacity")).toBe(0);
  });

  it("does not retarget the tweens when the strength has not changed", () => {
    const fake = fakeGsap();
    const smear = createVelocitySmear(fake.gsap, targets());

    smear.update(0);
    expect(fake.calls).toEqual([]);
    smear.update(SMEAR_FULL_SPEED);
    const after = fake.calls.length;
    smear.update(SMEAR_FULL_SPEED * 2); // still saturated
    expect(fake.calls.length).toBe(after);
  });

  it("rest() stops the timer and eases to rest now", () => {
    const fake = fakeGsap();
    const smear = createVelocitySmear(fake.gsap, targets());
    smear.update(SMEAR_FULL_SPEED);
    fake.idle.pause.mockClear();

    smear.rest();
    expect(fake.idle.pause).toHaveBeenCalledTimes(1);
    expect(fake.last("skewX")).toBe(0);
  });

  it("only leans the track when there are no copies", () => {
    const fake = fakeGsap();
    const skew = document.createElement("div");
    const smear = createVelocitySmear(fake.gsap, { skew, red: [], blue: [] });
    expect(fake.quickTo).toHaveBeenCalledTimes(1);
    smear.update(SMEAR_FULL_SPEED);
    expect(fake.calls).toEqual([{ target: skew, property: "skewX", value: 6 }]);
  });
});
