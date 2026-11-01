// Ported from vaid-jewellers src/components/three/stage-shell.test.tsx (V4). Changes: new generic props, bridge read from context, gate/off-screen cases added, turntable-key and freezeMode cases dropped.

import { readFileSync } from "node:fs";
import path from "node:path";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useEffect } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import { useStageBridge, type StageBridge } from "./stage-context";
import { StageShell, type StageShellProps } from "./stage-shell";

const gates = vi.hoisted(() => ({ afterLoad: false, interaction: false }));
vi.mock("@/components/motion/after-load", () => ({
  useAfterLoad: () => gates.afterLoad,
}));
vi.mock("@/components/motion/mount-gate", () => ({
  useMountGate: () => gates.interaction,
}));

const REDUCE = "(prefers-reduced-motion: reduce)";
const POSTER = {
  src: "/posters/robot.webp",
  alt: "A small robot waving",
  width: 1200,
  height: 900,
};

let media: ReturnType<typeof installMatchMedia>;
let lastBridge: StageBridge | null = null;

function Scene() {
  const bridge = useStageBridge();
  useEffect(() => {
    lastBridge = bridge;
  });
  return (
    <div data-testid="scene">{`motion=${bridge.motionAllowed} active=${bridge.active}`}</div>
  );
}

function Boom(): never {
  throw new Error("WebGL said no");
}

const shell = (extra: Partial<StageShellProps> = {}) => (
  <StageShell label="3D robot, drag to turn it" poster={POSTER} {...extra}>
    {extra.children ?? <Scene />}
  </StageShell>
);

const posterLayer = () =>
  screen.getByAltText(POSTER.alt).parentElement as HTMLElement;

const stubWebGL = () =>
  vi.stubGlobal("WebGLRenderingContext", function WebGLRenderingContext() {});

/** A controllable IntersectionObserver: `fire(true)` puts the stage on screen. */
function installObserver() {
  const seen: Array<{
    callback: IntersectionObserverCallback;
    options?: IntersectionObserverInit;
  }> = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit
      ) {
        seen.push({ callback, options });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
  );
  return {
    seen,
    fire(isIntersecting: boolean) {
      seen
        .at(-1)!
        .callback(
          [{ isIntersecting } as IntersectionObserverEntry],
          {} as IntersectionObserver
        );
    },
  };
}

beforeEach(() => {
  media = installMatchMedia();
  lastBridge = null;
  gates.afterLoad = false;
  gates.interaction = false;
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanup();
  media.restore();
  vi.unstubAllGlobals();
});

describe("StageShell without WebGL (jsdom)", () => {
  it("renders the poster with its alt inside a labelled role=img root, and does not mount the scene", () => {
    const { container } = render(shell());
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("role", "img");
    expect(root).toHaveAttribute("aria-label", "3D robot, drag to turn it");
    expect(root).toHaveAttribute("data-status", "idle");
    const img = screen.getByAltText(POSTER.alt);
    expect(img.tagName).toBe("IMG");
    expect(img).toHaveAttribute("src", POSTER.src);
    expect(img).toHaveAttribute("width", "1200");
    expect(img).toHaveAttribute("height", "900");
    expect(screen.queryByTestId("scene")).toBeNull();
  });
});

describe("StageShell root element", () => {
  const rootOf = (container: HTMLElement) =>
    container.firstElementChild as HTMLElement;

  it("passes root attributes through (tabIndex, aria-describedby, data-*, handlers)", () => {
    const onKeyDown = vi.fn();
    const { container } = render(
      shell({
        tabIndex: 0,
        "aria-describedby": "robot-help",
        onKeyDown,
        id: "robot-stage",
        ...{ "data-scene-slot": "hero" },
      })
    );
    const root = rootOf(container);
    expect(root).toHaveAttribute("tabindex", "0");
    expect(root).toHaveAttribute("aria-describedby", "robot-help");
    expect(root).toHaveAttribute("data-scene-slot", "hero");
    expect(root).toHaveAttribute("id", "robot-stage");
    root.focus();
    expect(root).toHaveFocus();
    fireEvent.keyDown(root, { key: "ArrowLeft" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onKeyDown.mock.calls[0][0].key).toBe("ArrowLeft");
  });

  it("keeps its own label and status: passthrough cannot override them", () => {
    const { container } = render(
      shell({ ...{ "data-status": "ready" }, title: "extra" })
    );
    const root = rootOf(container);
    expect(root).toHaveAttribute("data-status", "idle");
    expect(root).toHaveAttribute("aria-label", "3D robot, drag to turn it");
    expect(root).toHaveAttribute("role", "img");
    expect(root).toHaveAttribute("title", "extra");
  });

  it("styles the root from its CSS module, so a className can override position and size", () => {
    const { container } = render(shell({ className: "hero-stage" }));
    const root = rootOf(container);
    // no inline position or size: those defaults live in stage-shell.module.css
    expect(root.style.position).toBe("");
    expect(root.style.width).toBe("");
    expect(root.style.aspectRatio).toBe("");
    expect(root.classList).toContain("hero-stage");
    expect(root.classList.length).toBe(2);
  });

  it("gets a default size from the poster's proportions", () => {
    const { container } = render(shell());
    expect(rootOf(container).style.getPropertyValue("--stage-aspect")).toBe(
      "1200 / 900"
    );
  });

  it("merges a style prop with its own variables", () => {
    const { container } = render(shell({ style: { zIndex: 3 } }));
    const root = rootOf(container);
    expect(root.style.zIndex).toBe("3");
    expect(root.style.getPropertyValue("--stage-aspect")).toBe("1200 / 900");
  });
});

describe("StageShell CSS defaults", () => {
  const css = readFileSync(
    path.join(process.cwd(), "src/components/three/stage-shell.module.css"),
    "utf8"
  );

  it("are zero-specificity, so any className wins regardless of load order", () => {
    expect(css).toMatch(/:where\(\.root\)\s*\{/);
    expect(css).not.toMatch(/^\.root\b/m);
  });

  it("position the root and size it from the poster", () => {
    expect(css).toMatch(/position:\s*relative;/);
    expect(css).toMatch(/aspect-ratio:\s*var\(--stage-aspect\);/);
  });
});

describe("StageShell with WebGL", () => {
  beforeEach(stubWebGL);

  it("server-renders only the poster (no scene)", () => {
    const html = renderToString(shell());
    expect(html).toContain(POSTER.src);
    expect(html).toContain('data-status="idle"');
    expect(html).not.toContain("motion=");
  });

  it("mounts the scene on the client and keeps the poster until the first frame", () => {
    const { container } = render(shell());
    expect(screen.getByTestId("scene")).toHaveTextContent("motion=true");
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("data-status", "loading");
    expect(posterLayer().style.opacity).toBe("1");
    act(() => lastBridge!.onReady());
    expect(root).toHaveAttribute("data-status", "ready");
    expect(posterLayer().style.opacity).toBe("0");
    expect(posterLayer().style.transition).toBe(
      "opacity 400ms cubic-bezier(.76,0,.24,1)"
    );
  });

  it("never mounts 3D for visitors who prefer reduced motion: poster only", () => {
    media.setMatches(REDUCE, true);
    const { container } = render(shell());
    expect(screen.queryByTestId("scene")).toBeNull();
    expect(screen.getByAltText(POSTER.alt)).toBeInTheDocument();
    expect(posterLayer().style.transition).toBe("");
    expect(container.firstElementChild).toHaveAttribute("data-status", "idle");
  });

  it("unmounts 3D if reduced motion is switched on while it is showing", () => {
    render(shell());
    expect(screen.getByTestId("scene")).toBeInTheDocument();
    act(() => media.setMatches(REDUCE, true));
    expect(screen.queryByTestId("scene")).toBeNull();
    expect(posterLayer().style.opacity).toBe("1");
  });

  it("shows only the poster under the QA freeze", () => {
    window.history.replaceState(null, "", "/?qa=freeze");
    render(shell());
    expect(screen.queryByTestId("scene")).toBeNull();
  });

  it("falls back to the poster when the scene throws (e.g. context creation fails)", () => {
    const onStatusChange = vi.fn();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(shell({ onStatusChange, children: <Boom /> }));
    spy.mockRestore();
    expect(container.firstElementChild).toHaveAttribute("data-status", "error");
    expect(onStatusChange).toHaveBeenLastCalledWith("error");
    expect(posterLayer().style.opacity).toBe("1");
  });

  it("ignores stale context events once the scene has errored: poster stays, no remount", () => {
    const rendered = vi.fn();
    let fail = false;
    function FlakyScene() {
      const bridge = useStageBridge();
      useEffect(() => {
        lastBridge = bridge;
      });
      rendered();
      if (fail) throw new Error("scene broke");
      return <div data-testid="scene" />;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container, rerender } = render(shell({ children: <FlakyScene /> }));
    act(() => lastBridge!.onReady());
    const stale = lastBridge!;

    fail = true;
    rerender(shell({ children: <FlakyScene /> }));
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute("data-status", "error");
    const rendersAtError = rendered.mock.calls.length;

    // e.g. R3F's unmount-time forceContextLoss() reaching the old canvas listener
    act(() => stale.onContextLost());
    act(() => stale.onContextRestored());
    act(() => stale.onReady());
    spy.mockRestore();

    expect(root).toHaveAttribute("data-status", "error");
    expect(posterLayer().style.opacity).toBe("1");
    expect(screen.queryByTestId("scene")).toBeNull();
    expect(rendered).toHaveBeenCalledTimes(rendersAtError);
  });

  it("shows the poster again while the WebGL context is lost", () => {
    const { container } = render(shell());
    act(() => lastBridge!.onReady());
    act(() => lastBridge!.onContextLost());
    expect(container.firstElementChild).toHaveAttribute("data-status", "lost");
    expect(posterLayer().style.opacity).toBe("1");
    act(() => lastBridge!.onContextRestored());
    expect(container.firstElementChild).toHaveAttribute("data-status", "ready");
  });

  it('gate="idle" waits for the page to load and go idle', () => {
    const { rerender } = render(shell({ gate: "idle" }));
    expect(screen.queryByTestId("scene")).toBeNull();
    gates.interaction = true; // the wrong gate opening changes nothing
    rerender(shell({ gate: "idle" }));
    expect(screen.queryByTestId("scene")).toBeNull();
    gates.afterLoad = true;
    rerender(shell({ gate: "idle" }));
    expect(screen.getByTestId("scene")).toBeInTheDocument();
  });

  it('gate="interaction" waits for the mount gate', () => {
    gates.afterLoad = true;
    const { rerender } = render(shell({ gate: "interaction" }));
    expect(screen.queryByTestId("scene")).toBeNull();
    gates.interaction = true;
    rerender(shell({ gate: "interaction" }));
    expect(screen.getByTestId("scene")).toBeInTheDocument();
  });

  it("waits until the stage is near the viewport (rootMargin), then pauses it off-screen without unmounting", () => {
    const io = installObserver();
    render(shell({ rootMargin: "120px" }));
    expect(io.seen[0].options).toEqual({ rootMargin: "120px" });
    expect(screen.queryByTestId("scene")).toBeNull();

    act(() => io.fire(true));
    expect(screen.getByTestId("scene")).toHaveTextContent("active=true");
    act(() => io.fire(false));
    expect(screen.getByTestId("scene")).toHaveTextContent("active=false");
  });

  it("defaults rootMargin to 200px", () => {
    const io = installObserver();
    render(shell());
    expect(io.seen[0].options).toEqual({ rootMargin: "200px" });
  });

  it("fetches the poster eagerly at high priority only when asked", () => {
    const { unmount } = render(shell());
    expect(screen.getByAltText(POSTER.alt)).toHaveAttribute("loading", "lazy");
    unmount();
    render(shell({ poster: { ...POSTER, priority: true } }));
    const img = screen.getByAltText(POSTER.alt);
    expect(img).not.toHaveAttribute("loading");
    expect(img).toHaveAttribute("fetchpriority", "high");
  });
});
