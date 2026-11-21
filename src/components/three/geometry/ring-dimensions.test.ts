import { describe, expect, it } from "vitest";

import { caratToDiameterMm, ringInnerDiameterMm } from "./ring-dimensions";

describe("ringInnerDiameterMm (Indian ring size)", () => {
  it("matches the V4 size-guide figures", () => {
    // size 6: 46.4 mm round -> 14.77 mm; size 14: 54.4 mm -> 17.32 mm; size 26: 66.4 mm -> 21.14 mm
    expect(ringInnerDiameterMm(6)).toBeCloseTo(14.77, 2);
    expect(ringInnerDiameterMm(14)).toBeCloseTo(17.32, 2);
    expect(ringInnerDiameterMm(26)).toBeCloseTo(21.14, 2);
  });

  it("rejects sizes outside the Indian chart", () => {
    expect(() => ringInnerDiameterMm(0)).toThrow(RangeError);
    expect(() => ringInnerDiameterMm(40)).toThrow(RangeError);
    expect(() => ringInnerDiameterMm(12.5)).toThrow(RangeError);
  });
});

describe("caratToDiameterMm (round brilliant)", () => {
  it("returns the V4 chip diameters at the listed carats", () => {
    expect(caratToDiameterMm(0.1)).toBeCloseTo(3.0, 5);
    expect(caratToDiameterMm(0.3)).toBeCloseTo(4.3, 5);
    expect(caratToDiameterMm(1)).toBeCloseTo(6.5, 5);
  });

  it("interpolates between listed carats", () => {
    const d = caratToDiameterMm(0.4);
    expect(d).toBeGreaterThan(4.3);
    expect(d).toBeLessThan(5.2);
  });

  it("extrapolates by the cube-root law beyond the table", () => {
    // 2 ct: 6.5 * cbrt(2) = 8.19 mm; 0.05 ct: 3.0 * cbrt(0.5) = 2.38 mm
    expect(caratToDiameterMm(2)).toBeCloseTo(8.19, 2);
    expect(caratToDiameterMm(0.05)).toBeCloseTo(2.38, 2);
  });

  it("rejects non-positive weights", () => {
    expect(() => caratToDiameterMm(0)).toThrow(RangeError);
    expect(() => caratToDiameterMm(-1)).toThrow(RangeError);
  });
});
