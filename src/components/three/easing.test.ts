// Ported from vaid-jewellers src/components/three/easing.test.ts (V4). Changes: none.

import { describe, expect, it } from "vitest";

import { cubicBezier, EASE_INOUT, EASE_OUT } from "./easing";

describe("cubicBezier", () => {
  it("starts at 0 and ends at 1", () => {
    const ease = cubicBezier(0.65, 0, 0.35, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it("passes through the middle for a symmetric curve", () => {
    expect(EASE_INOUT(0.5)).toBeCloseTo(0.5, 5);
  });

  it("is linear for the linear control points", () => {
    const linear = cubicBezier(0.25, 0.25, 0.75, 0.75);
    expect(linear(0.3)).toBeCloseTo(0.3, 5);
  });

  it("front-loads progress for an ease-out curve", () => {
    // cubic-bezier(.22, 1, .36, 1) is most of the way there by the halfway point.
    expect(EASE_OUT(0.5)).toBeGreaterThan(0.85);
    expect(EASE_INOUT(0.25)).toBeLessThan(0.15);
  });

  it("never runs backwards", () => {
    let prev = 0;
    for (let i = 1; i <= 100; i += 1) {
      const v = EASE_INOUT(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });

  it("clamps progress outside 0..1", () => {
    expect(EASE_OUT(-1)).toBe(0);
    expect(EASE_OUT(3)).toBe(1);
  });
});
