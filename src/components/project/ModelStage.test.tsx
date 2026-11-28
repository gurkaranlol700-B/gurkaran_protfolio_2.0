import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import { ModelStage } from "./ModelStage";
import { KEY_STEP_RAD } from "./ModelStageMotion";
import { MODEL_STAGES } from "./ModelStagePresets";
import type { ModelStageSceneProps } from "./ModelStageScene";

/**
 * jsdom has no WebGL, so the WebGL side (ModelStageScene, loaded through
 * next/dynamic) is a stand-in: it records its props, hands the turntable
 * controls to the DOM side as the real turntable does, and reports its first
 * frame through the kit's bridge when the test says so. StageShell is real.
 */
const scene = vi.hoisted(() => ({
  props: null as ModelStageSceneProps | null,
  controls: { nudge: vi.fn(), reset: vi.fn() },
  ready: null as null | (() => void),
}));

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  const { useStageBridge } = await import("@/components/three/stage-context");
  function SceneStub(props: ModelStageSceneProps) {
    const bridge = useStageBridge();
    React.useEffect(() => {
      scene.props = props;
      scene.ready = bridge.onReady;
      if (props.controlsRef) props.controlsRef.current = scene.controls;
    });
    return React.createElement("canvas", { "data-testid": "canvas" });
  }
  return { default: () => SceneStub };
});

const gates = vi.hoisted(() => ({ interaction: true }));
vi.mock("@/components/motion/mount-gate", () => ({
  useMountGate: () => gates.interaction,
}));

const REDUCE = "(prefers-reduced-motion: reduce)";
const typewriter = MODEL_STAGES["journey-of-words"];

let media: ReturnType<typeof installMatchMedia>;

beforeEach(() => {
  media = installMatchMedia();
  vi.stubGlobal("WebGLRenderingContext", function WebGLRenderingContext() {});
  gates.interaction = true;
  scene.props = null;
  scene.ready = null;
  scene.controls.nudge.mockClear();
  scene.controls.reset.mockClear();
});

afterEach(() => {
  media.restore();
  vi.unstubAllGlobals();
});

/** The StageShell root, whatever its role is at the moment (img, then group). */
const stage = () => document.querySelector<HTMLElement>("[data-status]")!;

function goLive() {
  expect(scene.ready).not.toBeNull();
  act(() => scene.ready!());
}

describe("ModelStage", () => {
  it("server-renders the poster at its own 4:3 size, and no 3D", () => {
    const html = renderToString(<ModelStage preset={typewriter} priority />);
    expect(html).toContain(`src="${typewriter.poster.src}"`);
    expect(html).toContain('width="1600"');
    expect(html).toContain('height="1200"');
    expect(html).toContain('fetchPriority="high"');
    expect(html).toContain("--stage-aspect:1600 / 1200");
    const root = document.createElement("div");
    root.innerHTML = html;
    expect(root.querySelector('[role="img"]')).toHaveAttribute(
      "aria-label",
      `Still render of ${typewriter.subject}.`
    );
    expect(html).not.toContain("canvas");
    expect(html).not.toContain("tabindex");
  });

  it("describes the still until the first frame, then the live model and how to turn it", () => {
    render(<ModelStage preset={typewriter} />);
    expect(stage()).toHaveAccessibleName(
      `Still render of ${typewriter.subject}.`
    );
    expect(stage()).not.toHaveAttribute("tabindex");
    expect(stage()).toHaveAttribute("role", "img");
    expect(screen.getByTestId("canvas")).toBeInTheDocument();
    expect(scene.props?.preset).toBe(typewriter);
    expect(scene.props?.still).toBe(false);

    goLive();
    expect(stage()).toHaveAttribute("data-status", "ready");
    expect(stage()).toHaveAccessibleName(
      `3D model of ${typewriter.subject}. Drag it, or use the left and right arrow keys, to turn it.`
    );
    expect(stage()).toHaveAttribute("tabindex", "0");
    // interactive now: a labelled group, no longer an image
    expect(stage()).toHaveAttribute("role", "group");
    expect(screen.queryByRole("img")).toBeNull();
    const hint = screen.getByText("Drag to turn").parentElement!;
    expect(hint).toHaveAttribute("data-visible");
    expect(hint).toHaveAttribute("aria-hidden", "true");
  });

  it("turns with ←/→ and resets with Home or Escape, once live", () => {
    render(<ModelStage preset={typewriter} />);
    // before the first frame the keys are not ours
    expect(fireEvent.keyDown(stage(), { key: "ArrowRight" })).toBe(true);
    expect(scene.controls.nudge).not.toHaveBeenCalled();

    goLive();
    expect(fireEvent.keyDown(stage(), { key: "ArrowRight" })).toBe(false);
    expect(fireEvent.keyDown(stage(), { key: "ArrowLeft" })).toBe(false);
    expect(scene.controls.nudge.mock.calls).toEqual([
      [KEY_STEP_RAD],
      [-KEY_STEP_RAD],
    ]);
    fireEvent.keyDown(stage(), { key: "Home" });
    fireEvent.keyDown(stage(), { key: "Escape" });
    expect(scene.controls.reset).toHaveBeenCalledTimes(2);
  });

  it("leaves other keys and browser shortcuts alone", () => {
    render(<ModelStage preset={typewriter} />);
    goLive();
    for (const key of ["Tab", "ArrowDown", " ", "Enter"])
      expect(fireEvent.keyDown(stage(), { key })).toBe(true);
    expect(fireEvent.keyDown(stage(), { key: "ArrowLeft", altKey: true })).toBe(
      true
    );
    expect(
      fireEvent.keyDown(stage(), { key: "ArrowRight", ctrlKey: true })
    ).toBe(true);
    expect(scene.controls.nudge).not.toHaveBeenCalled();
  });

  it("waits for the mount gate before loading any 3D", () => {
    gates.interaction = false;
    render(<ModelStage preset={typewriter} />);
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(stage()).toHaveAttribute("data-status", "idle");
  });

  it("keeps the poster and loads no 3D under reduced motion", () => {
    media.setMatches(REDUCE, true);
    render(<ModelStage preset={typewriter} />);
    expect(screen.queryByTestId("canvas")).toBeNull();
    expect(stage()).toHaveAttribute("data-status", "idle");
    expect(screen.getByRole("img")).toHaveAccessibleName(
      `Still render of ${typewriter.subject}.`
    );
  });

  it("holds still for poster capture: no input, no hint, not focusable", () => {
    render(<ModelStage preset={typewriter} still gate="visible" />);
    expect(scene.props?.still).toBe(true);
    goLive();
    expect(stage()).not.toHaveAttribute("tabindex");
    // a capture is never interactive: it stays an image
    expect(stage()).toHaveAttribute("role", "img");
    expect(screen.queryByText("Drag to turn")).toBeNull();
    fireEvent.keyDown(stage(), { key: "ArrowRight" });
    expect(scene.controls.nudge).not.toHaveBeenCalled();
  });

  it("reports status changes", () => {
    const onStatusChange = vi.fn();
    render(<ModelStage preset={typewriter} onStatusChange={onStatusChange} />);
    goLive();
    expect(onStatusChange.mock.calls.map(([s]) => s)).toEqual([
      "loading",
      "ready",
    ]);
  });
});
