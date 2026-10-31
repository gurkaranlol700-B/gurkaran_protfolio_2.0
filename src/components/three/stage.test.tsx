import { act, cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installMatchMedia } from "@/components/motion/testing/match-media";

import {
  StageBridgeContext,
  useStageSettings,
  type StageBridge,
} from "./stage-context";
import { Stage, type StageProps } from "./stage";

/**
 * jsdom has no WebGL, so R3F is replaced by a DOM stand-in: <Canvas> records its
 * props and renders its children inline, useFrame callbacks run when `tick()`
 * says so, and onCreated receives a fake renderer around a real <canvas>.
 */
const r3f = vi.hoisted(() => ({
  frames: new Set<() => void>(),
  canvasProps: {} as Record<string, unknown>,
  canvas: null as HTMLCanvasElement | null,
  invalidate: () => {},
}));

vi.mock("@react-three/fiber", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
  const state = {
    camera: { lookAt: () => {} },
    invalidate: () => r3f.invalidate(),
    frameloop: "demand",
  };
  function Canvas(props: Record<string, unknown> & { children?: ReactNode }) {
    React.useEffect(() => {
      r3f.canvasProps = props;
    });
    const onCreated = props.onCreated as (s: unknown) => void;
    React.useEffect(() => {
      r3f.canvas = document.createElement("canvas");
      onCreated({
        gl: {
          setClearColor: () => {},
          debug: { checkShaderErrors: true },
          domElement: r3f.canvas,
        },
        invalidate: () => r3f.invalidate(),
      });
      // onCreated runs once per canvas, as in R3F
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return React.createElement("div", null, props.children);
  }
  function useFrame(callback: () => void) {
    const latestRef = React.useRef(callback);
    React.useEffect(() => {
      latestRef.current = callback;
    });
    React.useEffect(() => {
      const run = () => latestRef.current();
      r3f.frames.add(run);
      return () => {
        r3f.frames.delete(run);
      };
    }, []);
  }
  function useThree<T>(selector: (s: typeof state) => T): T {
    return selector(state);
  }
  return { Canvas, useFrame, useThree };
});
vi.mock("@react-three/drei/core/ContactShadows", () => ({
  ContactShadows: () => null,
}));
vi.mock("./studio-environment", () => ({
  StudioEnvironment: ({ children }: { children?: ReactNode }) => children,
}));

let media: ReturnType<typeof installMatchMedia>;
let clock = 0;

function TierProbe() {
  return <output>{useStageSettings().tier}</output>;
}

const tierShown = () => screen.getByRole("status").textContent;

function bridge(overrides: Partial<StageBridge> = {}): StageBridge {
  return {
    motionAllowed: true,
    active: true,
    onReady: vi.fn(),
    onContextLost: vi.fn(),
    onContextRestored: vi.fn(),
    ...overrides,
  };
}

function renderStage(
  props: Partial<StageProps> = {},
  value: StageBridge = bridge()
) {
  const ui = (p: Partial<StageProps>) => (
    <StageBridgeContext.Provider value={value}>
      <Stage {...p}>
        <TierProbe />
      </Stage>
    </StageBridgeContext.Provider>
  );
  const result = render(ui(props));
  return {
    ...result,
    update: (p: Partial<StageProps>) => result.rerender(ui(p)),
  };
}

/** Draw frames every `stepMs` for `durationMs`, as the render loop would. */
function frames(durationMs: number, stepMs: number) {
  act(() => {
    const end = clock + durationMs;
    for (; clock <= end; clock += stepMs) r3f.frames.forEach((f) => f());
  });
}

const dpr = () => r3f.canvasProps.dpr;

beforeEach(() => {
  media = installMatchMedia();
  clock = 0;
  r3f.frames.clear();
  r3f.canvasProps = {};
  r3f.canvas = null;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});

afterEach(() => {
  cleanup();
  media.restore();
  vi.restoreAllMocks();
});

describe("Stage quality tier", () => {
  it("starts high with dpr [1, 2] on a fine pointer", () => {
    renderStage();
    expect(tierShown()).toBe("high");
    expect(dpr()).toEqual([1, 2]);
  });

  it("starts low with dpr 1 on a coarse (touch) pointer", () => {
    media.setMatches("(pointer: coarse)", true);
    renderStage();
    expect(tierShown()).toBe("low");
    expect(dpr()).toBe(1);
  });

  it("lets initialTier override the device default, keeping the device dpr cap", () => {
    media.setMatches("(pointer: coarse)", true);
    renderStage({ initialTier: "high" });
    expect(tierShown()).toBe("high");
    expect(dpr()).toEqual([1, 1.5]);
    cleanup();
    media.setMatches("(pointer: coarse)", false);
    renderStage({ initialTier: "low" });
    expect(tierShown()).toBe("low");
    expect(dpr()).toBe(1);
  });

  it("does not read demand-mode gaps as a slow GPU while measure is off (the default in demand)", () => {
    renderStage();
    frames(20_000, 400); // 2.5 fps, but only because nothing asked for frames
    frames(4_000, 50); // and a slow stretch drawn while not measuring
    expect(tierShown()).toBe("high");
    expect(dpr()).toEqual([1, 2]);
  });

  it("tiers down and back up on frames drawn while measure is on", () => {
    const { update } = renderStage({ measure: true });
    frames(3_200, 50); // 20 fps while animating
    expect(tierShown()).toBe("low");
    expect(dpr()).toBe(1);
    frames(3_000, 1000 / 60);
    expect(tierShown()).toBe("high");
    expect(dpr()).toEqual([1, 2]);
    update({ measure: false });
    frames(10_000, 400);
    expect(tierShown()).toBe("high");
  });

  it("tiers a touch device up to dpr [1, 1.5] when it animates smoothly", () => {
    media.setMatches("(pointer: coarse)", true);
    renderStage({ measure: true });
    frames(3_000, 1000 / 60);
    expect(tierShown()).toBe("high");
    expect(dpr()).toEqual([1, 1.5]);
  });

  it("drops a partial sample when measure switches off between frames", () => {
    const { update } = renderStage({ measure: true });
    for (let burst = 0; burst < 30; burst += 1) {
      update({ measure: true });
      frames(100, 1000 / 60); // a short animation...
      update({ measure: false });
      clock += 1000; // ...then a gap with no frames at all
    }
    expect(tierShown()).toBe("high");
  });

  it('measures by default with frameloop="always"', () => {
    renderStage({ frameloop: "always" });
    frames(3_200, 50);
    expect(tierShown()).toBe("low");
  });

  it("does not monitor while motion is not allowed or the stage is off-screen", () => {
    renderStage({ measure: true }, bridge({ motionAllowed: false }));
    frames(3_200, 50);
    expect(tierShown()).toBe("high");
    cleanup();
    renderStage({ measure: true }, bridge({ active: false }));
    frames(3_200, 50);
    expect(tierShown()).toBe("high");
    expect(r3f.canvasProps.frameloop).toBe("never");
  });
});

describe("Stage context-loss listeners", () => {
  it("forwards context loss and restore to the bridge while mounted", () => {
    const b = bridge();
    renderStage({}, b);
    const lost = new Event("webglcontextlost", { cancelable: true });
    r3f.canvas!.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(b.onContextLost).toHaveBeenCalledTimes(1);
    r3f.canvas!.dispatchEvent(new Event("webglcontextrestored"));
    expect(b.onContextRestored).toHaveBeenCalledTimes(1);
  });

  it("detaches from the canvas on unmount, so R3F's forceContextLoss() reaches nobody", () => {
    const b = bridge();
    const { unmount } = renderStage({}, b);
    const canvas = r3f.canvas!;
    unmount();
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    expect(b.onContextLost).not.toHaveBeenCalled();
    expect(b.onContextRestored).not.toHaveBeenCalled();
  });
});
