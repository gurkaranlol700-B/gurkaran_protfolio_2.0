import { describe, expect, it } from "vitest";

import {
  CORNER_PX,
  DESKTOP_MIN_PX,
  DISTANCE_K,
  FLICK_S,
  GAP_RATIO,
  MAX_TEXTURE_PX,
  PAPER_LINEAR,
  PIN_LENGTH,
  PIN_QUERY,
  RADIUS_K,
  SCRUB,
  SEGMENTS_DESKTOP,
  SEGMENTS_TABLET,
  VEL_MAX,
  bendPoint,
  captionOf,
  cardCentre,
  cardPose,
  cardTransform,
  dampTo,
  dragScroll,
  formatCount,
  fovFor,
  indexAt,
  isCardVisible,
  layoutFor,
  offsetAt,
  offsetForScroll,
  oklchToLinearSrgb,
  progressForIndex,
  projectX,
  releaseIndex,
  scrollForIndex,
  segmentsFor,
  textureSize,
  velocityShift,
  type RibbonLayout,
} from "./ribbon-math";

const desktop = (): RibbonLayout =>
  layoutFor({ cardW: 490, cardH: 306.25, bandW: 1440, bandH: 354 });

describe("the brief's numbers", () => {
  it("pins 200svh from 768px wide and 600px tall with a 0.8s scrub", () => {
    expect(PIN_QUERY).toBe("(min-width: 768px) and (min-height: 600px)");
    expect(PIN_LENGTH).toBe(2);
    expect(SCRUB).toBe(0.8);
  });

  it("bends about 48 segments on a desktop, fewer on a tablet", () => {
    expect(SEGMENTS_DESKTOP).toBe(48);
    expect(SEGMENTS_TABLET).toBeLessThan(SEGMENTS_DESKTOP);
    expect(segmentsFor(DESKTOP_MIN_PX)).toBe(48);
    expect(segmentsFor(1440)).toBe(48);
    expect(segmentsFor(1279)).toBe(SEGMENTS_TABLET);
    expect(segmentsFor(820)).toBe(SEGMENTS_TABLET);
  });

  it("caps textures at 1280px a side", () => {
    expect(MAX_TEXTURE_PX).toBe(1280);
    expect(textureSize(960, 600)).toEqual({ width: 960, height: 600 });
    expect(textureSize(1600, 1000)).toEqual({ width: 1280, height: 800 });
    expect(textureSize(1000, 1600)).toEqual({ width: 800, height: 1280 });
    expect(textureSize(1280, 800)).toEqual({ width: 1280, height: 800 });
  });

  it("rounds the cards as the DOM cards (--radius-md)", () => {
    expect(CORNER_PX).toBe(16);
  });
});

describe("offset, index and scroll", () => {
  it("runs the offset 0 -> n-1 over the pin, clamped", () => {
    expect(offsetAt(0, 8)).toBe(0);
    expect(offsetAt(0.5, 8)).toBe(3.5);
    expect(offsetAt(1, 8)).toBe(7);
    expect(offsetAt(-1, 8)).toBe(0);
    expect(offsetAt(2, 8)).toBe(7);
    expect(offsetAt(Number.NaN, 8)).toBe(0);
    expect(offsetAt(0.5, 1)).toBe(0);
  });

  it("names the card nearest the centre", () => {
    expect(indexAt(0, 8)).toBe(0);
    expect(indexAt(2.49, 8)).toBe(2);
    expect(indexAt(2.5, 8)).toBe(3);
    expect(indexAt(9, 8)).toBe(7);
    expect(indexAt(-3, 8)).toBe(0);
    expect(indexAt(Number.NaN, 8)).toBe(0);
  });

  it("maps a card to its scroll position and back", () => {
    expect(progressForIndex(0, 8)).toBe(0);
    expect(progressForIndex(7, 8)).toBe(1);
    expect(progressForIndex(12, 8)).toBe(1);
    expect(progressForIndex(3, 1)).toBe(0);
    expect(scrollForIndex(0, 8, 1000, 2800)).toBe(1000);
    expect(scrollForIndex(7, 8, 1000, 2800)).toBe(2800);
    for (let i = 0; i < 8; i++) {
      const y = scrollForIndex(i, 8, 1000, 2800);
      expect(offsetForScroll(y, 8, 1000, 2800)).toBeCloseTo(i, 9);
    }
    expect(offsetForScroll(500, 8, 1000, 2800)).toBe(0);
    expect(offsetForScroll(5000, 8, 1000, 2800)).toBe(7);
    expect(offsetForScroll(1500, 8, 1000, 1000)).toBe(0);
  });

  it("turns a drag of one pitch to the left into one card on", () => {
    // 1800px of pin for 7 steps: one card is 1800/7 px of scroll
    expect(dragScroll(-500, 500, 8, 1000, 2800)).toBeCloseTo(1800 / 7, 9);
    expect(dragScroll(250, 500, 8, 1000, 2800)).toBeCloseTo(-900 / 7, 9);
    expect(dragScroll(-500, 0, 8, 1000, 2800)).toBe(0);
    expect(dragScroll(-500, 500, 1, 1000, 2800)).toBe(0);
  });

  it("lets a drag go at most one card past the nearest", () => {
    expect(releaseIndex(2.2, 0, 8)).toBe(2);
    expect(releaseIndex(2.2, 3, 8)).toBe(3);
    expect(releaseIndex(2.2, 30, 8)).toBe(3);
    expect(releaseIndex(2.2, -30, 8)).toBe(1);
    expect(releaseIndex(6.9, 30, 8)).toBe(7);
    expect(releaseIndex(0.1, -30, 8)).toBe(0);
    expect(releaseIndex(2, Number.NaN, 8)).toBe(2);
    expect(FLICK_S).toBeGreaterThan(0);
  });
});

describe("layout", () => {
  it("derives the pitch, the cylinder and the camera from the band", () => {
    const layout = desktop();
    expect(layout.pitch).toBeCloseTo(490 * (1 + GAP_RATIO), 2);
    expect(layout.radius).toBeCloseTo(1440 * RADIUS_K, 2);
    expect(layout.distance).toBeCloseTo(1440 * DISTANCE_K, 2);
    expect(layout.segments).toBe(48);
    expect(
      layoutFor({ cardW: 350, cardH: 219, bandW: 820, bandH: 260 }).segments
    ).toBe(SEGMENTS_TABLET);
  });

  it("picks the field of view that draws z = 0 at one px per unit", () => {
    const fov = fovFor(354, 1440);
    const visible = 2 * 1440 * Math.tan(((fov / 2) * Math.PI) / 180);
    expect(visible).toBeCloseTo(354, 6);
    expect(fovFor(0, 1440)).toBe(30);
  });
});

describe("the bend", () => {
  it("wraps world x onto a cylinder: x = R sin a, z = R (cos a - 1)", () => {
    const R = 1000;
    expect(bendPoint(0, R)).toEqual({ x: 0, z: 0, a: 0 });
    const p = bendPoint(500, R);
    expect(p.a).toBeCloseTo(0.5, 9);
    expect(p.x).toBeCloseTo(R * Math.sin(0.5), 9);
    expect(p.z).toBeCloseTo(R * (Math.cos(0.5) - 1), 9);
    // the sides curve away from the viewer, symmetrically
    const q = bendPoint(-500, R);
    expect(q.x).toBeCloseTo(-p.x, 9);
    expect(q.z).toBeCloseTo(p.z, 9);
    expect(p.z).toBeLessThan(0);
  });

  it("projects as CSS perspective does: 1:1 at z = 0, smaller behind", () => {
    expect(projectX(100, 0, 1000)).toBe(100);
    expect(projectX(100, -1000, 1000)).toBe(50);
  });

  it("places card i at (i - offset) pitches from the centre", () => {
    const layout = desktop();
    expect(cardCentre(3, 3, layout)).toBe(0);
    expect(cardCentre(4, 3, layout)).toBeCloseTo(layout.pitch, 9);
    expect(cardCentre(0, 2.5, layout)).toBeCloseTo(-2.5 * layout.pitch, 9);
  });

  it("draws the centre card and its neighbours, and nothing past the band", () => {
    const layout = desktop();
    expect(isCardVisible(0, layout)).toBe(true);
    expect(isCardVisible(layout.pitch, layout)).toBe(true);
    expect(isCardVisible(-layout.pitch, layout)).toBe(true);
    expect(isCardVisible(6 * layout.pitch, layout)).toBe(false);
    expect(isCardVisible(-6 * layout.pitch, layout)).toBe(false);
  });

  it("never lets a card wrap round the back into view", () => {
    // sweep a card outward: once it leaves the band it never returns, and
    // it has left before its far edge reaches 90 degrees
    for (const layout of [
      desktop(),
      layoutFor({ cardW: 350, cardH: 219, bandW: 820, bandH: 260 }),
      layoutFor({ cardW: 600, cardH: 375, bandW: 2560, bandH: 420 }),
    ]) {
      let gone = false;
      for (let cx = 0; cx < layout.radius * 3; cx += 5) {
        const visible = isCardVisible(cx, layout);
        if (gone) expect(visible).toBe(false);
        if (!visible) gone = true;
        if ((cx + layout.cardW / 2) / layout.radius >= Math.PI / 2) {
          expect(visible).toBe(false);
        }
      }
      expect(gone).toBe(true);
      // even a point at 90 degrees projects outside the band
      const back = bendPoint((layout.radius * Math.PI) / 2, layout.radius);
      expect(projectX(back.x, back.z, layout.distance)).toBeGreaterThan(
        layout.bandW / 2
      );
    }
  });

  it("turns a card tangent to the cylinder, its centre on it", () => {
    const layout = desktop();
    const pose = cardPose(4, 3, layout);
    const { x, z, a } = bendPoint(layout.pitch, layout.radius);
    expect(pose).toMatchObject({ x, z, a, visible: true });
    expect(pose.a).toBeGreaterThan(0);
    expect(cardPose(3, 3, layout)).toMatchObject({ x: 0, z: 0, a: 0 });
  });

  it("writes the DOM card's transform, and parks a hidden one outside the band", () => {
    const layout = desktop();
    expect(cardTransform(cardPose(3, 3, layout), layout)).toBe(
      "translate3d(0px, 0px, 0px) rotateY(0rad)"
    );
    const right = cardTransform(cardPose(4, 3, layout), layout);
    expect(right).toMatch(
      /^translate3d\(\d+(\.\d+)?px, 0px, -\d+(\.\d+)?px\) rotateY\(0\.\d+rad\)$/
    );
    expect(cardTransform(cardPose(0, 7, layout), layout)).toBe(
      `translate3d(${-(1440 / 2 + 490)}px, 0px, 0px)`
    );
    expect(cardTransform(cardPose(7, 0, layout), layout)).toBe(
      `translate3d(${1440 / 2 + 490}px, 0px, 0px)`
    );
  });
});

describe("the RGB shift", () => {
  it("follows the offset's velocity, clamped both ways", () => {
    expect(velocityShift(0)).toBe(0);
    expect(velocityShift(1)).toBeGreaterThan(0);
    expect(velocityShift(-1)).toBeLessThan(0);
    expect(velocityShift(1e6)).toBe(VEL_MAX);
    expect(velocityShift(-1e6)).toBe(-VEL_MAX);
    expect(velocityShift(Number.NaN)).toBe(0);
    expect(VEL_MAX).toBeLessThan(0.05);
  });

  it("eases toward its target, frame-rate independent", () => {
    const one = dampTo(1, 0, 9, 1 / 30);
    const two = dampTo(dampTo(1, 0, 9, 1 / 60), 0, 9, 1 / 60);
    expect(one).toBeCloseTo(two, 9);
    expect(one).toBeLessThan(1);
    expect(dampTo(1, 0, 9, 0)).toBe(1);
    expect(dampTo(1, 0, 9, 10)).toBeCloseTo(0, 9);
  });
});

describe("the caption", () => {
  it("reads title · summary · 03 / 08", () => {
    expect(formatCount(2, 8)).toBe("03 / 08");
    expect(formatCount(0, 8)).toBe("01 / 08");
    expect(formatCount(9, 12)).toBe("10 / 12");
    expect(
      captionOf({ title: "SEAWALL", summary: "A horror game." }, 2, 8)
    ).toBe("SEAWALL · A horror game. · 03 / 08");
  });
});

describe("colour", () => {
  it("turns the paper token into linear sRGB (#f2f3f6 encoded)", () => {
    const [r, g, b] = PAPER_LINEAR;
    expect(r).toBeCloseTo(0.8862, 3);
    expect(g).toBeCloseTo(0.9, 3);
    expect(b).toBeCloseTo(0.9227, 3);
    const encode = (v: number) =>
      Math.round(
        (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055) * 255
      );
    expect([r, g, b].map(encode)).toEqual([242, 243, 246]);
    // white and black land on the ends
    expect(oklchToLinearSrgb(1, 0, 0).map((v) => Math.round(v * 1000))).toEqual(
      [1000, 1000, 1000]
    );
    expect(oklchToLinearSrgb(0, 0, 0)).toEqual([0, 0, 0]);
  });
});
