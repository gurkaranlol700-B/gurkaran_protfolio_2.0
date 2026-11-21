import { act, render } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import type { MeshPhysicalMaterial } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { METALS, type MetalId } from "./metals";
import { StageSettingsContext, type StageSettings } from "./stage-context";
import {
  useMetalMaterial,
  type MetalMaterialOptions,
} from "./use-metal-material";

/** R3F stand-in: useFrame callbacks run when `frame()` says so. */
const r3f = vi.hoisted(() => ({
  frames: new Set<() => void>(),
  invalidate: vi.fn(),
}));

vi.mock("@react-three/fiber", async () => {
  const React = await vi.importActual<typeof import("react")>("react");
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
  const state = { invalidate: () => r3f.invalidate() };
  function useThree<T>(selector: (s: typeof state) => T): T {
    return selector(state);
  }
  return { useFrame, useThree };
});

let now = 0;
const frame = (ms = 0) => {
  now += ms;
  act(() => r3f.frames.forEach((run) => run()));
};

beforeEach(() => {
  now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  r3f.invalidate.mockClear();
});

afterEach(() => vi.restoreAllMocks());

let material: MeshPhysicalMaterial | null = null;

function Probe({
  metal,
  options,
}: {
  metal: MetalId;
  options?: MetalMaterialOptions;
}) {
  const m = useMetalMaterial(metal, options);
  useEffect(() => {
    material = m;
  });
  return null;
}

const settings = (motionAllowed: boolean): StageSettings => ({
  tier: "high",
  motionAllowed,
  active: true,
});

function mount(
  motionAllowed: boolean,
  metal: MetalId,
  options?: MetalMaterialOptions
) {
  const wrap = (node: ReactNode) => (
    <StageSettingsContext.Provider value={settings(motionAllowed)}>
      {node}
    </StageSettingsContext.Provider>
  );
  const view = render(wrap(<Probe metal={metal} options={options} />));
  return {
    ...view,
    setMetal: (next: MetalId, nextOptions?: MetalMaterialOptions) =>
      view.rerender(
        wrap(<Probe metal={next} options={nextOptions ?? options} />)
      ),
  };
}

const rgb = (m: MeshPhysicalMaterial) => [m.color.r, m.color.g, m.color.b];

describe("useMetalMaterial", () => {
  it("starts as the requested metal's physical preset", () => {
    mount(true, "gold18");
    const m = material!;
    const gold = METALS.gold18;
    expect(rgb(m)).toEqual([...gold.color].map((c) => expect.closeTo(c, 5)));
    expect(m.metalness).toBe(1);
    expect(m.roughness).toBeCloseTo(gold.roughness);
    expect(m.envMapIntensity).toBeCloseTo(gold.envMapIntensity);
    // never exactly 0: crossing zero recompiles the shader mid-transition
    expect(m.clearcoat).toBeCloseTo(0.001);
  });

  it("re-tints over the transition, eased, when motion is allowed", () => {
    const view = mount(true, "gold18", { transitionMs: 600 });
    const m = material!;
    view.setMetal("white18");
    frame(); // the first animated frame starts the clock
    frame(300);
    const mid = m.color.g;
    expect(mid).toBeGreaterThan(METALS.gold18.color[1]);
    expect(mid).toBeLessThan(METALS.white18.color[1]);
    expect(r3f.invalidate).toHaveBeenCalled();

    frame(300);
    expect(rgb(m)).toEqual(
      [...METALS.white18.color].map((c) => expect.closeTo(c, 5))
    );
    expect(m.clearcoat).toBeCloseTo(METALS.white18.clearcoat);
    r3f.invalidate.mockClear();
    frame(16);
    expect(r3f.invalidate).not.toHaveBeenCalled();
  });

  it("switches at once when motion is not allowed, or with no transition", () => {
    const still = mount(false, "gold18");
    still.setMetal("rose18");
    expect(rgb(material!)).toEqual(
      [...METALS.rose18.color].map((c) => expect.closeTo(c, 5))
    );
    still.unmount();

    const instant = mount(true, "gold18", { transitionMs: 0 });
    instant.setMetal("silver925");
    expect(material!.roughness).toBeCloseTo(METALS.silver925.roughness);
  });

  it("keeps one material across re-tints and disposes it on unmount", () => {
    const view = mount(false, "gold18");
    const first = material!;
    const dispose = vi.spyOn(first, "dispose");
    view.setMetal("white18");
    expect(material).toBe(first);
    view.unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("applies the surface options", () => {
    mount(false, "gold22", { doubleSided: true, normalScale: 0.5 });
    expect(material!.side).toBe(2); // DoubleSide
    expect(material!.normalScale.x).toBe(0.5);
  });
});
