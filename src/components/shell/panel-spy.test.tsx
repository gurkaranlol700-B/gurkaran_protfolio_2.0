import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { COARSE_POINTER_QUERY } from "@/components/motion/motion";
import { installMatchMedia } from "@/components/motion/testing/match-media";

import { bandMargin, topmost, usePanelAt, viewportCentre } from "./panel-spy";
import { installIntersectionObserver } from "./testing/intersection";

describe("topmost", () => {
  it("is the last crossing panel in page order (it paints on top)", () => {
    const order = ["top", "about", "timeline"];
    expect(topmost(new Set(["about"]), order)).toBe("about");
    // an overlap: the panel sliding over wins
    expect(topmost(new Set(["top", "about"]), order)).toBe("about");
    expect(topmost(new Set(["timeline", "top"]), order)).toBe("timeline");
    expect(topmost(new Set(), order)).toBeNull();
  });
});

describe("bandMargin", () => {
  it("leaves a 1px band at the line", () => {
    expect(bandMargin(450, 900)).toBe("-450px 0px -449px 0px");
    expect(bandMargin(46, 844)).toBe("-46px 0px -797px 0px");
  });

  it("stays inside the viewport", () => {
    expect(bandMargin(-20, 900)).toBe("-0px 0px -899px 0px");
    expect(bandMargin(5000, 900)).toBe("-899px 0px -0px 0px");
    expect(bandMargin(10.6, 100)).toBe("-11px 0px -88px 0px");
  });
});

function Probe() {
  const hit = usePanelAt(viewportCentre);
  return <output>{hit ? `${hit.id}:${hit.scene}` : "none"}</output>;
}

function Page() {
  return (
    <>
      <section id="top" data-panel="" data-scene="light" />
      <section id="about" data-panel="" data-scene="dark" />
      <section id="ticker" data-panel="" data-scene="light" />
      <div id="not-a-panel" data-scene="dark" />
      <Probe />
    </>
  );
}

let io: ReturnType<typeof installIntersectionObserver>;
let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  io = installIntersectionObserver();
  media = installMatchMedia();
  vi.stubGlobal("innerHeight", 900);
  vi.stubGlobal("innerWidth", 1440);
});

afterEach(() => {
  media.restore();
  vi.unstubAllGlobals();
});

describe("usePanelAt (the scroll-spy)", () => {
  it("watches every [data-panel] through a 1px band at the line", () => {
    render(<Page />);
    expect(io.observers).toHaveLength(1);
    expect(io.live().options?.rootMargin).toBe("-450px 0px -449px 0px");
    expect(io.live().targets.map((t) => t.id)).toEqual([
      "top",
      "about",
      "ticker",
    ]);
  });

  it("reports the panel under the line, the top one in an overlap", () => {
    render(<Page />);
    expect(screen.getByRole("status")).toHaveTextContent("none");
    act(() => io.cross(["top"]));
    expect(screen.getByRole("status")).toHaveTextContent("top:light");
    act(() => io.cross(["top", "about"]));
    expect(screen.getByRole("status")).toHaveTextContent("about:dark");
    act(() => io.cross(["ticker"]));
    expect(screen.getByRole("status")).toHaveTextContent("ticker:light");
  });

  it("keeps the last panel while none crosses the line", () => {
    render(<Page />);
    act(() => io.cross(["about"]));
    act(() => io.cross([]));
    expect(screen.getByRole("status")).toHaveTextContent("about:dark");
  });

  it("moves the band when the window is resized", async () => {
    render(<Page />);
    vi.stubGlobal("innerHeight", 700);
    vi.stubGlobal("innerWidth", 1000);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    await vi.waitFor(() =>
      expect(io.live().options?.rootMargin).toBe("-350px 0px -349px 0px")
    );
    expect(io.observers[0].disconnected).toBe(true);
  });

  it("ignores height-only resizes on touch screens (the browser bars sliding)", async () => {
    media.setMatches(COARSE_POINTER_QUERY, true);
    render(<Page />);
    vi.stubGlobal("innerHeight", 780);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(io.observers).toHaveLength(1);
  });

  it("disconnects on unmount", () => {
    const { unmount } = render(<Page />);
    unmount();
    expect(io.observers[0].disconnected).toBe(true);
  });
});
