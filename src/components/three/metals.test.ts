import { describe, expect, it } from "vitest";

import {
  GEMS,
  METALS,
  METAL_IDS,
  gemForTier,
  hexToLinear,
  lerpMetal,
  linearToHex,
} from "./metals";

describe("linearToHex / hexToLinear", () => {
  it("converts linear F0 to the sRGB hex the V4 direction lists", () => {
    // Hand-checked: linear 0.66 -> sRGB 0.832 -> 0xd4; linear 0.24 -> 0x86.
    expect(linearToHex([1, 0.66, 0.24])).toBe("#ffd486");
    expect(linearToHex([0, 0, 0])).toBe("#000000");
  });

  it("round-trips a hex colour", () => {
    expect(linearToHex(hexToLinear("#27a36c"))).toBe("#27a36c");
  });

  it("rejects malformed hex", () => {
    expect(() => hexToLinear("27a36c")).toThrow();
    expect(() => hexToLinear("#27a36")).toThrow();
  });
});

describe("metal presets", () => {
  it("match the sRGB colours in the V4 art direction table (§8.2)", () => {
    expect(linearToHex(METALS.gold22.color)).toBe("#ffd486");
    expect(linearToHex(METALS.gold18.color)).toBe("#fddfaa");
    expect(linearToHex(METALS.rose18.color)).toBe("#facbb8");
    expect(linearToHex(METALS.white18.color)).toBe("#e7e8eb");
    expect(linearToHex(METALS.silver925.color)).toBe("#faf9f6");
  });

  it("are fully metallic and polished", () => {
    for (const metal of Object.values(METALS)) {
      expect(metal.metalness).toBe(1);
      expect(metal.roughness).toBeGreaterThan(0);
      expect(metal.roughness).toBeLessThanOrEqual(0.2);
    }
  });

  it("lists every preset once, keyed by its own id", () => {
    expect(METAL_IDS).toEqual([
      "gold22",
      "gold18",
      "rose18",
      "white18",
      "silver925",
    ]);
    for (const id of METAL_IDS) expect(METALS[id].id).toBe(id);
  });
});

describe("lerpMetal", () => {
  const gold = METALS.gold22;
  const white = METALS.white18;

  it("returns the start preset at t=0 and the end preset at t=1", () => {
    expect(lerpMetal(gold, white, 0).color).toEqual([1, 0.66, 0.24]);
    expect(lerpMetal(gold, white, 1).color).toEqual([0.8, 0.81, 0.83]);
    expect(lerpMetal(gold, white, 1).roughness).toBe(0.06);
  });

  it("interpolates colour in linear space and scalars linearly", () => {
    const mid = lerpMetal(gold, white, 0.5);
    expect(mid.color[0]).toBeCloseTo(0.9, 6);
    expect(mid.color[1]).toBeCloseTo(0.735, 6);
    expect(mid.color[2]).toBeCloseTo(0.535, 6);
    expect(mid.roughness).toBeCloseTo(0.1, 6);
    expect(mid.envMapIntensity).toBeCloseTo((1.15 + 1.3) / 2, 6);
  });

  it("clamps t outside 0..1", () => {
    expect(lerpMetal(gold, white, 2).roughness).toBe(0.06);
    expect(lerpMetal(gold, white, -1).roughness).toBe(0.14);
  });
});

describe("gemForTier", () => {
  it("keeps the full preset on the high tier", () => {
    expect(gemForTier(GEMS.diamond, "high")).toEqual(GEMS.diamond);
  });

  it("drops to 2 bounces and no aberration on the low tier", () => {
    const low = gemForTier(GEMS.diamond, "low");
    expect(low.bounces).toBe(2);
    expect(low.aberrationStrength).toBe(0);
    expect(low.ior).toBe(2.42);
  });

  it("never raises bounces for gems that already use fewer", () => {
    expect(GEMS.emerald.bounces).toBe(2);
    expect(gemForTier(GEMS.emerald, "low").bounces).toBe(2);
  });
});
