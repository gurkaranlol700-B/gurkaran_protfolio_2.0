import { describe, expect, it } from "vitest";

import {
  CARD_FROM,
  CARD_TO,
  CONTENT_AT,
  GROW_END,
  IMAGE_ASPECT,
  PIN_LENGTH,
  ROBOT_BOX,
  clipPathOf,
  contentShownAt,
  fitsAtRest,
  fitsIn,
  growAt,
  insetAt,
  pictureScaleAt,
  pictureStartScale,
  scrimAt,
  shadeAt,
  trackSizes,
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

describe("fitsIn", () => {
  it("allows a pixel of rounding, no more", () => {
    expect(fitsIn(500, 500)).toBe(true);
    expect(fitsIn(500.8, 500)).toBe(true);
    expect(fitsIn(502, 500)).toBe(false);
  });
});

describe("trackSizes", () => {
  it("reads a resolved grid-template-rows value as px sizes", () => {
    expect(trackSizes("467.547px 27.5px")).toEqual([467.547, 27.5]);
    expect(trackSizes("[top] 100px [mid] 20px [end]")).toEqual([100, 20]);
    expect(trackSizes("0px")).toEqual([0]);
  });

  it("is empty when the rows are not resolved to px", () => {
    expect(trackSizes("")).toEqual([]);
    expect(trackSizes("none")).toEqual([]);
    expect(trackSizes("1fr auto")).toEqual([]);
    expect(trackSizes("100px auto")).toEqual([]);
  });
});

describe("fitsAtRest", () => {
  // the pinned content at 1366x657 in Chromium (border-box, rows 1fr auto)
  const at1366x657 = {
    gridTemplateRows: "467.547px 27.5px",
    rowGap: "32px",
    height: "617.58px",
    boxSizing: "border-box",
    paddingTop: "64.29px",
    paddingBottom: "26.28px",
    borderTopWidth: "0px",
    borderBottomWidth: "0px",
  };

  it("fits while the 1fr row takes up the slack (the rows add up to the box)", () => {
    expect(fitsAtRest(at1366x657)).toBe(true);
  });

  it("does not fit once the rows add up to more than the box", () => {
    // the same content in a box 2px too short
    expect(fitsAtRest({ ...at1366x657, height: "615.5px" })).toBe(false);
    // 1px of rounding is allowed, as in fitsIn
    expect(fitsAtRest({ ...at1366x657, height: "616.8px" })).toBe(true);
  });

  it("counts the gaps between rows, and the padding only for border-box", () => {
    const rows = {
      ...at1366x657,
      gridTemplateRows: "100px 100px 100px",
      rowGap: "10px",
      paddingTop: "50px",
      paddingBottom: "50px",
    };
    expect(fitsAtRest({ ...rows, height: "420px" })).toBe(true);
    expect(fitsAtRest({ ...rows, height: "418px" })).toBe(false);
    expect(
      fitsAtRest({ ...rows, height: "320px", boxSizing: "content-box" })
    ).toBe(true);
    // "normal" is no gap
    expect(fitsAtRest({ ...rows, rowGap: "normal", height: "400px" })).toBe(
      true
    );
  });

  it("does not pin what it cannot measure", () => {
    expect(fitsAtRest({ ...at1366x657, gridTemplateRows: "none" })).toBe(false);
    expect(fitsAtRest({ ...at1366x657, gridTemplateRows: "" })).toBe(false);
    expect(fitsAtRest({ ...at1366x657, height: "auto" })).toBe(false);
  });
});

describe("scrimAt", () => {
  it("keeps the small card clear, then fades the scrim in over the second half", () => {
    expect(scrimAt(0)).toBe(0);
    expect(scrimAt(0.5)).toBe(0);
    expect(scrimAt(0.75)).toBe(0.5);
    expect(scrimAt(1)).toBe(1);
    expect(scrimAt(2)).toBe(1);
  });
});

describe("pictureStartScale", () => {
  const VIEWPORTS: Array<[number, number]> = [
    [1440, 900],
    [768, 1024],
    [1024, 768],
    [1366, 657],
    [1920, 1080],
    [2560, 1080],
    [834, 1194],
  ];

  /** The picture's drawn size (object-fit: cover) and the small card's half-size. */
  function layout(vw: number, vh: number) {
    const wide = vw / vh > IMAGE_ASPECT;
    const w = wide ? vw : vh * IMAGE_ASPECT;
    const h = wide ? vw / IMAGE_ASPECT : vh;
    return { w, h, halfX: 0.12 * vw, halfY: 0.18 * vh };
  }

  it("frames the whole robot, head to feet, inside the small card", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const s = pictureStartScale(vw, vh);
      const { w, h, halfX, halfY } = layout(vw, vh);
      const top = (0.5 - ROBOT_BOX.y0) * h * s;
      const bottom = (ROBOT_BOX.y1 - 0.5) * h * s;
      const left = (0.5 - ROBOT_BOX.x0) * w * s;
      const right = (ROBOT_BOX.x1 - 0.5) * w * s;
      expect(Math.max(top, bottom), `${vw}x${vh}`).toBeLessThanOrEqual(
        halfY + 0.5
      );
      expect(Math.max(left, right), `${vw}x${vh}`).toBeLessThanOrEqual(
        halfX + 0.5
      );
    }
  });

  it("still covers the small card, and never scales up", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const s = pictureStartScale(vw, vh);
      const { w, h, halfX, halfY } = layout(vw, vh);
      expect(s * w).toBeGreaterThanOrEqual(2 * halfX - 0.5);
      expect(s * h).toBeGreaterThanOrEqual(2 * halfY - 0.5);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it("is about 0.45 at 1440x900 and 768x1024", () => {
    expect(pictureStartScale(1440, 900)).toBeCloseTo(0.45, 2);
    expect(pictureStartScale(768, 1024)).toBeCloseTo(0.442, 2);
  });

  it("is 1 for a stage with no size", () => {
    expect(pictureStartScale(0, 900)).toBe(1);
    expect(pictureStartScale(1440, Number.NaN)).toBe(1);
  });
});

describe("pictureScaleAt", () => {
  it("runs from the start scale to 1 with the grow", () => {
    const start = pictureStartScale(1440, 900);
    expect(pictureScaleAt(0, 1440, 900)).toBe(start);
    expect(pictureScaleAt(1, 1440, 900)).toBe(1);
    expect(pictureScaleAt(0.5, 1440, 900)).toBeCloseTo((start + 1) / 2, 3);
  });
});
