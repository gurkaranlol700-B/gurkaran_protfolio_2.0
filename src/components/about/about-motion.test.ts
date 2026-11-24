import { describe, expect, it } from "vitest";

import { HOME_SCENES } from "@/components/shell/scenes";

import {
  CARD_FROM,
  CARD_TO,
  CONTENT_AT,
  GROW_END,
  PIN_LENGTH,
  clipPathOf,
  contentShownAt,
  fitsIn,
  growAt,
  insetAt,
  refreshPriorityFor,
  shadeAt,
  wordShiftAt,
} from "./about-motion";

describe("about-motion: the plan's numbers", () => {
  it("pins for 150svh and grows the card from inset(32% 38% r16) to inset(3% 3% r24)", () => {
    expect(PIN_LENGTH).toBe(1.5);
    expect(CARD_FROM).toEqual({ y: 32, x: 38, r: 16 });
    expect(CARD_TO).toEqual({ y: 3, x: 3, r: 24 });
    expect(clipPathOf(CARD_FROM)).toBe("inset(32% 38% round 16px)");
    expect(clipPathOf(CARD_TO)).toBe("inset(3% 3% round 24px)");
  });

  it("brings the content in at 90% grown", () => {
    expect(CONTENT_AT).toBe(0.9);
  });
});

describe("growAt", () => {
  it("runs 0 -> 1 over the grow share of the pin, then holds", () => {
    expect(growAt(0)).toBe(0);
    expect(growAt(GROW_END / 2)).toBeCloseTo(0.5);
    expect(growAt(GROW_END)).toBe(1);
    expect(growAt(1)).toBe(1);
  });

  it("clamps out-of-range and non-finite progress", () => {
    expect(growAt(-0.2)).toBe(0);
    expect(growAt(3)).toBe(1);
    expect(growAt(Number.NaN)).toBe(0);
  });

  it("leaves a hold after the grow, so the full panel can be read", () => {
    expect(GROW_END).toBeGreaterThan(0.5);
    expect(GROW_END).toBeLessThan(1);
  });
});

describe("insetAt", () => {
  it("interpolates every side and the radius linearly", () => {
    expect(insetAt(0)).toEqual(CARD_FROM);
    expect(insetAt(1)).toEqual(CARD_TO);
    expect(insetAt(0.5)).toEqual({ y: 17.5, x: 20.5, r: 20 });
  });

  it("clamps outside 0..1", () => {
    expect(insetAt(-1)).toEqual(CARD_FROM);
    expect(insetAt(2)).toEqual(CARD_TO);
  });

  it("starts as a small centred card and ends as a near-full panel", () => {
    // visible share of the stage: (100 - 2 * inset)%
    const start = insetAt(0);
    expect(100 - 2 * start.x).toBe(24);
    expect(100 - 2 * start.y).toBe(36);
    const end = insetAt(1);
    expect(100 - 2 * end.x).toBe(94);
    expect(100 - 2 * end.y).toBe(94);
  });

  it("rounds to 3 decimals for short CSS", () => {
    expect(clipPathOf(insetAt(1 / 3))).toBe(
      "inset(22.333% 26.333% round 18.667px)"
    );
  });
});

describe("wordShiftAt", () => {
  it("moves each word 40vw by the end of the grow", () => {
    expect(wordShiftAt(0, 1440)).toBe(0);
    expect(wordShiftAt(1, 1440)).toBe(576);
    expect(wordShiftAt(0.5, 1000)).toBe(200);
    expect(wordShiftAt(4, 1000)).toBe(400);
  });
});

describe("shadeAt", () => {
  it("darkens the backdrop from brightness 0.5 to 0.15", () => {
    expect(1 - shadeAt(0)).toBeCloseTo(0.5);
    expect(1 - shadeAt(1)).toBeCloseTo(0.15);
    expect(shadeAt(0.5)).toBe(0.675);
  });
});

describe("contentShownAt", () => {
  it("shows the content from 90% grown, and hides it again below", () => {
    expect(contentShownAt(0.89)).toBe(false);
    expect(contentShownAt(0.9)).toBe(true);
    expect(contentShownAt(1)).toBe(true);
  });
});

describe("refreshPriorityFor", () => {
  it("follows the home page order: earlier scenes refresh first", () => {
    const priorities = HOME_SCENES.map((s) => refreshPriorityFor(s.id));
    const sorted = [...priorities].sort((a, b) => b - a);
    expect(priorities).toEqual(sorted);
    expect(new Set(priorities).size).toBe(HOME_SCENES.length);
    expect(refreshPriorityFor("about")).toBeGreaterThan(
      refreshPriorityFor("timeline")
    );
    expect(Math.min(...priorities)).toBeGreaterThan(0);
  });

  it("throws for an id that is not a home scene", () => {
    expect(() => refreshPriorityFor("nope")).toThrow(/not a home scene/);
  });
});

describe("fitsIn", () => {
  it("allows a pixel of rounding, no more", () => {
    expect(fitsIn(500, 500)).toBe(true);
    expect(fitsIn(500.8, 500)).toBe(true);
    expect(fitsIn(502, 500)).toBe(false);
  });
});
