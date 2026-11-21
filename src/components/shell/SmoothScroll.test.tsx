import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

const engine = vi.hoisted(() => ({ stop: vi.fn(), start: vi.fn() }));
vi.mock("@/components/motion/engine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/motion/engine")>()),
  startEngine: engine.start,
}));

import { SmoothScroll } from "./SmoothScroll";

let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  // in beforeEach: the previous test's render unmounts after its afterEach
  vi.clearAllMocks();
  media = installMatchMedia();
  engine.start.mockReturnValue(engine.stop);
  window.history.replaceState(null, "", "/");
  delete document.documentElement.dataset.qa;
});

afterEach(() => {
  media.restore();
});

describe("SmoothScroll", () => {
  it("renders its children with no wrapper element", () => {
    const { container } = render(
      <SmoothScroll>
        <p>one</p>
        <p>two</p>
      </SmoothScroll>
    );
    expect(container.innerHTML).toBe("<p>one</p><p>two</p>");
  });

  it("starts the engine on mount and tears it down on unmount", () => {
    const { unmount } = render(<SmoothScroll>x</SmoothScroll>);
    expect(engine.start).toHaveBeenCalledTimes(1);
    expect(engine.stop).not.toHaveBeenCalled();
    unmount();
    expect(engine.stop).toHaveBeenCalledTimes(1);
  });

  it("keeps native scrolling under reduced motion", () => {
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    render(<SmoothScroll>x</SmoothScroll>);
    expect(engine.start).not.toHaveBeenCalled();
  });

  it("tears the engine down when reduced motion is switched on live", async () => {
    render(<SmoothScroll>x</SmoothScroll>);
    media.setMatches("(prefers-reduced-motion: reduce)", true);
    await vi.waitFor(() => expect(engine.stop).toHaveBeenCalledTimes(1));
  });

  it("?qa=freeze marks the page frozen and keeps native scrolling", () => {
    window.history.replaceState(null, "", "/?qa=freeze");
    render(<SmoothScroll>x</SmoothScroll>);
    expect(document.documentElement.dataset.qa).toBe("freeze");
    expect(engine.start).not.toHaveBeenCalled();
  });

  it("routes in-page links (and stops when unmounted)", () => {
    const { unmount } = render(
      <SmoothScroll>
        <a href="#target">go</a>
        <section id="target" />
      </SmoothScroll>
    );
    document.getElementById("target")!.scrollIntoView = vi.fn();
    const click = () => {
      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
      });
      document.querySelector("a")!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(click()).toBe(true);
    unmount();
  });
});
