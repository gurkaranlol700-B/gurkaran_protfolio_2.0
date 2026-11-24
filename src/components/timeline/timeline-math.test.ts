import { describe, expect, it } from "vitest";

import { HOME_SCENES } from "@/components/shell/scenes";

import {
  ACTIVE_LINE,
  GHOST_GAP,
  GHOST_RATE,
  MAX_OFFSET_PX,
  MAX_PIN_SCREENS,
  MAX_SKEW_DEG,
  SMEAR_FULL_SPEED,
  activeSlideAt,
  counterLabel,
  fitsIn,
  ghostPositions,
  pinLength,
  refreshPriorityFor,
  scrollForOffset,
  smearAt,
  smearFrame,
  trackDistance,
  trackVelocity,
} from "./timeline-math";

describe("the master plan's numbers", () => {
  it("caps the pin at 300svh, drifts the ghost at half speed, smears within 6deg and 3px", () => {
    expect(MAX_PIN_SCREENS).toBe(3);
    expect(GHOST_RATE).toBe(0.5);
    expect(MAX_SKEW_DEG).toBe(6);
    expect(MAX_OFFSET_PX).toBe(3);
  });
});

describe("trackDistance", () => {
  it("is the track's width past the viewport's", () => {
    expect(trackDistance(5000, 1440)).toBe(3560);
  });

  it("is never negative, and 0 for nonsense", () => {
    expect(trackDistance(800, 1440)).toBe(0);
    expect(trackDistance(Number.NaN, 1440)).toBe(0);
    expect(trackDistance(Infinity, 1440)).toBe(0);
  });
});

describe("pinLength", () => {
  it("scrolls one px per px of travel when that fits the budget", () => {
    expect(pinLength(1200, 900)).toBe(1200);
  });

  it("never exceeds three screens, however long the track", () => {
    expect(pinLength(9000, 900)).toBe(2700);
    for (const distance of [0, 1, 500, 2699, 2700, 2701, 1e6]) {
      expect(pinLength(distance, 900)).toBeLessThanOrEqual(3 * 900);
    }
  });

  it("is 0 when there is nothing to travel or no screen", () => {
    expect(pinLength(0, 900)).toBe(0);
    expect(pinLength(-10, 900)).toBe(0);
    expect(pinLength(500, 0)).toBe(0);
    expect(pinLength(Number.NaN, 900)).toBe(0);
  });
});

describe("trackVelocity", () => {
  it("scales the scroll speed by how far the track moves per scrolled px", () => {
    // a 2700px pin moving the track 5400px: the track moves twice as fast
    expect(trackVelocity(1000, 5400, 2700)).toBe(2000);
    expect(trackVelocity(-500, 5400, 2700)).toBe(-1000);
  });

  it("is 0 without a pin or travel, or for nonsense", () => {
    expect(trackVelocity(1000, 5400, 0)).toBe(0);
    expect(trackVelocity(1000, 0, 2700)).toBe(0);
    expect(trackVelocity(Number.NaN, 5400, 2700)).toBe(0);
  });
});

describe("smearAt", () => {
  it("is 0 at rest and grows with speed", () => {
    expect(smearAt(0)).toBe(0);
    expect(smearAt(SMEAR_FULL_SPEED / 2)).toBe(0.5);
    expect(smearAt(-SMEAR_FULL_SPEED / 4)).toBe(-0.25);
  });

  it("saturates at +-1", () => {
    expect(smearAt(SMEAR_FULL_SPEED * 10)).toBe(1);
    expect(smearAt(-SMEAR_FULL_SPEED * 10)).toBe(-1);
  });

  it("treats nonsense as rest", () => {
    expect(smearAt(Number.NaN)).toBe(0);
    expect(smearAt(Infinity)).toBe(0);
  });
});

describe("smearFrame", () => {
  it("draws nothing at rest", () => {
    expect(smearFrame(0)).toEqual({ skew: 0, red: 0, blue: 0, opacity: 0 });
  });

  it("leans into the motion with red trailing and blue leading", () => {
    expect(smearFrame(1)).toEqual({ skew: 6, red: 3, blue: -3, opacity: 1 });
    expect(smearFrame(-0.5)).toEqual({
      skew: -3,
      red: -1.5,
      blue: 1.5,
      opacity: 0.5,
    });
  });

  it("never passes 6deg of skew or 3px of offset", () => {
    for (const s of [-100, -1.01, -1, -0.3, 0, 0.7, 1, 1.5, 100]) {
      const frame = smearFrame(s);
      expect(Math.abs(frame.skew)).toBeLessThanOrEqual(MAX_SKEW_DEG);
      expect(Math.abs(frame.red)).toBeLessThanOrEqual(MAX_OFFSET_PX);
      expect(Math.abs(frame.blue)).toBeLessThanOrEqual(MAX_OFFSET_PX);
      expect(frame.opacity).toBeGreaterThanOrEqual(0);
      expect(frame.opacity).toBeLessThanOrEqual(1);
    }
  });

  it("treats nonsense as rest", () => {
    expect(smearFrame(Number.NaN)).toEqual(smearFrame(0));
  });

  it("stays inside the limits for any scroll speed, end to end", () => {
    for (const v of [-1e5, -4000, -10, 0, 10, 2999, 3001, 1e5]) {
      const frame = smearFrame(smearAt(trackVelocity(v, 6000, 2700)));
      expect(Math.abs(frame.skew)).toBeLessThanOrEqual(6);
      expect(Math.abs(frame.red)).toBeLessThanOrEqual(3);
    }
  });
});

describe("activeSlideAt", () => {
  // month slides start 900, 1800, 2400 and 3000px along (the intro is
  // before them); a 1000px viewport; 2600px of travel
  const starts = [900, 1800, 2400, 3000];

  it("is -1 before the first slide reaches the line", () => {
    expect(activeSlideAt(0, starts, 1000, 2600)).toBe(-1);
    expect(activeSlideAt(499, starts, 1000, 2600)).toBe(-1);
  });

  it("is the last slide whose left edge passed 40% of the viewport", () => {
    expect(ACTIVE_LINE).toBe(0.4);
    expect(activeSlideAt(500, starts, 1000, 2600)).toBe(0);
    expect(activeSlideAt(1399, starts, 1000, 2600)).toBe(0);
    expect(activeSlideAt(1400, starts, 1000, 2600)).toBe(1);
    expect(activeSlideAt(2000, starts, 1000, 2600)).toBe(2);
  });

  it("is the last slide at the end of the travel, even a narrow one", () => {
    expect(activeSlideAt(2600, starts, 1000, 2600)).toBe(3);
    expect(activeSlideAt(2599.5, starts, 1000, 2600)).toBe(3);
  });

  it("is -1 without slides", () => {
    expect(activeSlideAt(100, [], 1000, 2600)).toBe(-1);
  });
});

describe("scrollForOffset", () => {
  it("maps travel to the pin's scroll range", () => {
    expect(scrollForOffset(0, 4000, 1000, 3000)).toBe(1000);
    expect(scrollForOffset(2000, 4000, 1000, 3000)).toBe(2000);
    expect(scrollForOffset(4000, 4000, 1000, 3000)).toBe(3000);
  });

  it("clamps to the pin", () => {
    expect(scrollForOffset(-50, 4000, 1000, 3000)).toBe(1000);
    expect(scrollForOffset(9000, 4000, 1000, 3000)).toBe(3000);
  });

  it("goes to the start without travel or for nonsense", () => {
    expect(scrollForOffset(100, 0, 1000, 3000)).toBe(1000);
    expect(scrollForOffset(Number.NaN, 4000, 1000, 3000)).toBe(1000);
  });
});

describe("ghostPositions", () => {
  it("puts each word at half its slide's start when they do not touch", () => {
    expect(ghostPositions([1000, 2400, 3600], [300, 300, 300])).toEqual([
      500, 1200, 1800,
    ]);
  });

  it("pushes a word along so it never overlaps the one before", () => {
    const widths = [700, 650, 600];
    const at = ghostPositions([1000, 2000, 2600], widths);
    expect(at[0]).toBe(500);
    expect(at[1]).toBe(500 + 700 + GHOST_GAP);
    expect(at[2]).toBe(at[1] + 650 + GHOST_GAP);
    for (let i = 1; i < at.length; i++) {
      expect(at[i]).toBeGreaterThanOrEqual(at[i - 1] + widths[i - 1]);
    }
  });

  it("is empty without slides", () => {
    expect(ghostPositions([], [])).toEqual([]);
  });
});

describe("counterLabel", () => {
  it("counts from 01, with 00 before the first slide", () => {
    expect(counterLabel(-1, 5)).toBe("00 / 05");
    expect(counterLabel(0, 5)).toBe("01 / 05");
    expect(counterLabel(4, 5)).toBe("05 / 05");
    expect(counterLabel(11, 12)).toBe("12 / 12");
  });
});

describe("refreshPriorityFor", () => {
  it("follows the home page order: earlier scenes refresh first", () => {
    const priorities = HOME_SCENES.map((s) => refreshPriorityFor(s.id));
    for (let i = 1; i < priorities.length; i++) {
      expect(priorities[i]).toBeLessThan(priorities[i - 1]);
    }
    expect(refreshPriorityFor("timeline")).toBeLessThan(
      refreshPriorityFor("about")
    );
    expect(refreshPriorityFor("timeline")).toBeGreaterThan(
      refreshPriorityFor("work")
    );
  });

  it("throws for a scene that is not on the home page", () => {
    expect(() => refreshPriorityFor("nope")).toThrow(/not a home scene/);
  });
});

describe("fitsIn", () => {
  it("allows 1px of rounding", () => {
    expect(fitsIn(500, 500)).toBe(true);
    expect(fitsIn(501, 500)).toBe(true);
    expect(fitsIn(502, 500)).toBe(false);
  });
});
