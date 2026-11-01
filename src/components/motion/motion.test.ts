import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  COARSE_POINTER_QUERY,
  TOUCH_FIRST_QUERY,
  isCoarsePointer,
  isTouchFirst,
} from "./motion";
import { installMatchMedia } from "./testing/match-media";

let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  media = installMatchMedia();
});

afterEach(() => {
  media.restore();
  vi.unstubAllGlobals();
});

describe("isCoarsePointer", () => {
  it("is (pointer: coarse), read live", () => {
    expect(COARSE_POINTER_QUERY).toBe("(pointer: coarse)");
    expect(isCoarsePointer()).toBe(false);
    media.setMatches(COARSE_POINTER_QUERY, true);
    expect(isCoarsePointer()).toBe(true);
  });

  it("does not count a narrow window or a hover-less device as coarse", () => {
    media.setMatches(TOUCH_FIRST_QUERY, true);
    expect(isCoarsePointer()).toBe(false);
  });

  it("is false where matchMedia does not exist", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(isCoarsePointer()).toBe(false);
    expect(isTouchFirst()).toBe(false);
  });
});

describe("isTouchFirst", () => {
  it("treats coarse or hover-less pointers and narrow screens as touch-first", () => {
    expect(TOUCH_FIRST_QUERY).toBe(
      "(hover: none), (pointer: coarse), (max-width: 1023.98px)"
    );
    expect(isTouchFirst()).toBe(false);
    media.setMatches(TOUCH_FIRST_QUERY, true);
    expect(isTouchFirst()).toBe(true);
  });
});
