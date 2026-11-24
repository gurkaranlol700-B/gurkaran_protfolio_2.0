import { describe, expect, it } from "vitest";

import { HOME_SCENES } from "@/components/shell/scenes";

import {
  announcement,
  counterLabel,
  homePinScreens,
  homeSegments,
  homeStateFor,
  indexFromSearch,
  refreshPriorityFor,
  searchWithIndex,
  segmentAt,
  segmentForIndex,
  segmentScroll,
} from "./drum-state";

describe("the home pin", () => {
  it("is 50svh of ring + 50svh per flagship: 3.5 screens for six", () => {
    expect(homePinScreens(6)).toBe(3.5);
    expect(homeSegments(6)).toBe(7);
  });

  it("maps progress to segments: the ring first, then one per card", () => {
    expect(segmentAt(0, 6)).toBe(0);
    expect(segmentAt(-0.2, 6)).toBe(0);
    expect(segmentAt(0.1, 6)).toBe(0);
    expect(segmentAt(1 / 7 + 0.001, 6)).toBe(1);
    expect(segmentAt(0.5, 6)).toBe(3);
    expect(segmentAt(0.999, 6)).toBe(6);
    expect(segmentAt(1, 6)).toBe(6);
    expect(segmentAt(NaN, 6)).toBe(0);
  });

  it("segment 0 is the ring; segment s is card s - 1 on the drum", () => {
    expect(homeStateFor(0)).toEqual({ fold: 0, rotation: 0 });
    expect(homeStateFor(1)).toEqual({ fold: 1, rotation: 0 });
    expect(homeStateFor(6)).toEqual({ fold: 1, rotation: 5 });
    expect(segmentForIndex(0)).toBe(1);
    expect(segmentForIndex(5)).toBe(6);
  });

  it("scrolls to the middle of a segment (and clamps the segment)", () => {
    expect(segmentScroll(1000, 1700, 0, 6)).toBe(1050);
    expect(segmentScroll(1000, 1700, 3, 6)).toBe(1350);
    expect(segmentScroll(1000, 1700, 9, 6)).toBe(1650);
    expect(segmentScroll(1000, 1700, -2, 6)).toBe(1050);
    // the middle of segment s is inside segment s
    for (let s = 0; s < 7; s++) {
      const y = segmentScroll(0, 700, s, 6);
      expect(segmentAt(y / 700, 6)).toBe(s);
    }
  });

  it("refresh priority follows the page order, earlier scenes first", () => {
    const priorities = HOME_SCENES.map((s) => refreshPriorityFor(s.id));
    expect([...priorities].sort((a, b) => b - a)).toEqual(priorities);
    expect(refreshPriorityFor("works")).toBeLessThan(
      refreshPriorityFor("work")
    );
    expect(refreshPriorityFor("works")).toBeGreaterThan(
      refreshPriorityFor("studio")
    );
    expect(() => refreshPriorityFor("nope")).toThrow(/not a home scene/);
  });
});

describe("?i= on /work", () => {
  it("reads the card, 1-based, clamped to the drum", () => {
    expect(indexFromSearch("?i=3", 17)).toBe(2);
    expect(indexFromSearch("?qa=freeze&i=1", 17)).toBe(0);
    expect(indexFromSearch("?i=99", 17)).toBe(16);
    expect(indexFromSearch("?i=0", 17)).toBe(0);
  });

  it("ignores a missing or broken value", () => {
    expect(indexFromSearch("", 17)).toBeNull();
    expect(indexFromSearch("?i=", 17)).toBeNull();
    expect(indexFromSearch("?i=two", 17)).toBeNull();
    expect(indexFromSearch("?i=-3", 17)).toBeNull();
    expect(indexFromSearch("?i=2.5", 17)).toBeNull();
    expect(indexFromSearch("?i=3", 0)).toBeNull();
  });

  it("writes the card and keeps every other parameter", () => {
    expect(searchWithIndex("", 0)).toBe("?i=1");
    expect(searchWithIndex("?i=4", 6)).toBe("?i=7");
    expect(searchWithIndex("?qa=freeze", 2)).toBe("?qa=freeze&i=3");
  });
});

describe("words", () => {
  it("announces 'Project 3 of 7: …'", () => {
    expect(announcement(2, 7, "Vaid Jewellers")).toBe(
      "Project 3 of 7: Vaid Jewellers"
    );
  });

  it("counts as 07 / 17", () => {
    expect(counterLabel(6, 17)).toBe("07 / 17");
    expect(counterLabel(0, 6)).toBe("01 / 06");
    expect(counterLabel(99, 120)).toBe("100 / 120");
  });
});
