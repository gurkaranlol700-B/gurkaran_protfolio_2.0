// Ported from vaid-jewellers src/components/shared/use-motion-allowed.test.tsx (V4). Changes: match-media helper import path.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { installMatchMedia } from "./testing/match-media";

import { isQaFreeze } from "./motion";
import {
  getMotionAllowed,
  useMotionAllowed,
  useQaFreeze,
} from "./use-motion-allowed";
import { useReducedMotion } from "./use-reduced-motion";

const REDUCE = "(prefers-reduced-motion: reduce)";

function Probe() {
  const allowed = useMotionAllowed();
  const reduced = useReducedMotion();
  const frozen = useQaFreeze();
  return (
    <output>{`allowed=${allowed} reduced=${reduced} frozen=${frozen}`}</output>
  );
}

let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  media = installMatchMedia();
  window.history.replaceState(null, "", "/");
  delete document.documentElement.dataset.qa;
});

afterEach(() => {
  cleanup();
  media.restore();
});

describe("isQaFreeze", () => {
  it("is on for ?qa=freeze or data-qa=freeze, off otherwise", () => {
    expect(isQaFreeze("?qa=freeze", undefined)).toBe(true);
    expect(isQaFreeze("?x=1&qa=freeze", undefined)).toBe(true);
    expect(isQaFreeze("", "freeze")).toBe(true);
    expect(isQaFreeze("?qa=other", "other")).toBe(false);
    expect(isQaFreeze("", undefined)).toBe(false);
  });
});

describe("getMotionAllowed (non-React callers: GSAP/Lenis setup, handlers)", () => {
  it("is true when nothing asks for stillness", () => {
    expect(getMotionAllowed()).toBe(true);
  });

  it("is false while the OS asks for reduced motion, live", () => {
    media.setMatches(REDUCE, true);
    expect(getMotionAllowed()).toBe(false);
    media.setMatches(REDUCE, false);
    expect(getMotionAllowed()).toBe(true);
  });

  it("is false under the QA freeze (URL or data-qa)", () => {
    window.history.replaceState(null, "", "/?qa=freeze");
    expect(getMotionAllowed()).toBe(false);
    window.history.replaceState(null, "", "/");
    document.documentElement.dataset.qa = "freeze";
    expect(getMotionAllowed()).toBe(false);
  });

  it("agrees with useMotionAllowed", () => {
    media.setMatches(REDUCE, true);
    render(<Probe />);
    expect(screen.getByRole("status")).toHaveTextContent(
      `allowed=${getMotionAllowed()}`
    );
  });
});

describe("useReducedMotion / useMotionAllowed", () => {
  it("allows motion when nothing asks for stillness", () => {
    render(<Probe />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "allowed=true reduced=false frozen=false"
    );
  });

  it("follows the OS reduce-motion setting live", () => {
    render(<Probe />);
    act(() => media.setMatches(REDUCE, true));
    expect(screen.getByRole("status")).toHaveTextContent(
      "allowed=false reduced=true frozen=false"
    );
    act(() => media.setMatches(REDUCE, false));
    expect(screen.getByRole("status")).toHaveTextContent(
      "allowed=true reduced=false"
    );
  });

  it("freezes for QA screenshots with ?qa=freeze", () => {
    window.history.replaceState(null, "", "/dev/kit?qa=freeze");
    render(<Probe />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "allowed=false reduced=false frozen=true"
    );
  });

  it("freezes when a QA script sets data-qa=freeze on <html> after load", async () => {
    render(<Probe />);
    document.documentElement.dataset.qa = "freeze";
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "allowed=false reduced=false frozen=true"
      )
    );
  });

  it("shares one OS listener between many components and removes it on unmount", () => {
    const { unmount } = render(
      <>
        <Probe />
        <Probe />
        <Probe />
      </>
    );
    expect(media.listenerCount(REDUCE)).toBeLessThanOrEqual(2);
    unmount();
    expect(media.listenerCount(REDUCE)).toBe(0);
  });

  it("renders the still (no-motion) state on the server", () => {
    expect(renderToString(<Probe />)).toContain("allowed=false");
  });
});
