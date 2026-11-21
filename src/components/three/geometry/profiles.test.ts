import { describe, expect, it } from "vitest";

import { bandProfile, latheFromProfile } from "./profiles";

const RING = { innerRadius: 8.66, width: 2.2, thickness: 1.7 };

describe("bandProfile", () => {
  const { points } = bandProfile(RING);

  it("is a closed loop, so the lathe makes a solid band", () => {
    const first = points[0];
    const last = points[points.length - 1];
    expect(last.x).toBeCloseTo(first.x, 9);
    expect(last.y).toBeCloseTo(first.y, 9);
  });

  it("touches the finger exactly at the inner radius and peaks at inner radius + thickness", () => {
    const xs = points.map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(8.66, 6);
    expect(Math.max(...xs)).toBeCloseTo(8.66 + 1.7, 6);
  });

  it("spans exactly the band width", () => {
    const ys = points.map((p) => p.y);
    expect(Math.max(...ys)).toBeCloseTo(1.1, 6);
    expect(Math.min(...ys)).toBeCloseTo(-1.1, 6);
  });

  it("reports where the outer face sits in the lathe's v coordinate", () => {
    const profile = bandProfile(RING);
    expect(profile.outerStart).toBeCloseTo(0.25, 6);
    expect(profile.outerEnd).toBeCloseTo(0.75, 6);
    const at = (v: number) =>
      profile.points[Math.round(v * (profile.points.length - 1))];
    expect(Math.abs(at(profile.outerStart).y)).toBeCloseTo(1.1, 3);
    expect(at(0.5).x).toBeCloseTo(8.66 + 1.7, 6);
  });

  it("lathes into a band with unit, outward-facing normals everywhere (seams included)", () => {
    const lathe = latheFromProfile(bandProfile(RING), 16);
    const pos = lathe.getAttribute("position");
    const nor = lathe.getAttribute("normal");
    let outer = 0;
    const innerSeam: number[] = [];
    for (let i = 0; i < pos.count; i += 1) {
      expect(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i))).toBeCloseTo(
        1,
        6
      );
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (r > Math.hypot(pos.getX(outer), pos.getZ(outer))) outer = i;
      if (Math.abs(r - 8.66) < 1e-6) innerSeam.push(i);
    }
    const radialDot = (i: number) =>
      (pos.getX(i) * nor.getX(i) + pos.getZ(i) * nor.getZ(i)) /
      Math.hypot(pos.getX(i), pos.getZ(i));
    expect(radialDot(outer)).toBeGreaterThan(0.99);
    expect(innerSeam.length).toBeGreaterThan(0);
    for (const i of innerSeam) expect(radialDot(i)).toBeLessThan(-0.99);
  });

  it("winds lathe triangles the same way as its normals (front faces are the outside)", () => {
    const lathe = latheFromProfile(bandProfile(RING), 16);
    const pos = lathe.getAttribute("position");
    const nor = lathe.getAttribute("normal");
    const index = lathe.index!;
    let agree = 0;
    let total = 0;
    for (let t = 0; t < index.count; t += 3) {
      const [i0, i1, i2] = [
        index.getX(t),
        index.getX(t + 1),
        index.getX(t + 2),
      ];
      const e1 = [
        pos.getX(i1) - pos.getX(i0),
        pos.getY(i1) - pos.getY(i0),
        pos.getZ(i1) - pos.getZ(i0),
      ];
      const e2 = [
        pos.getX(i2) - pos.getX(i0),
        pos.getY(i2) - pos.getY(i0),
        pos.getZ(i2) - pos.getZ(i0),
      ];
      const face = [
        e1[1] * e2[2] - e1[2] * e2[1],
        e1[2] * e2[0] - e1[0] * e2[2],
        e1[0] * e2[1] - e1[1] * e2[0],
      ];
      if (Math.hypot(face[0], face[1], face[2]) < 1e-12) continue;
      total += 1;
      if (
        face[0] * nor.getX(i0) +
          face[1] * nor.getY(i0) +
          face[2] * nor.getZ(i0) >
        0
      )
        agree += 1;
    }
    expect(agree).toBe(total);
  });

  it("can lathe an open arc (an open kada)", () => {
    const full = latheFromProfile(bandProfile(RING), 32);
    const arc = latheFromProfile(bandProfile(RING), 32, 0.2, Math.PI * 2 - 0.4);
    full.computeBoundingBox();
    arc.computeBoundingBox();
    expect(arc.getAttribute("position").count).toBe(
      full.getAttribute("position").count
    );
    // The gap is centred on phi = 0, which lathe maps to +z.
    expect(arc.boundingBox!.max.z).toBeLessThan(full.boundingBox!.max.z);
  });

  it("makes the inner face flatter than the domed outer face (a D / comfort section)", () => {
    // Halfway up the band, the outer face has dropped far less than the inner face has risen.
    const near = (target: number, side: "in" | "out") =>
      points
        .filter((p) => (side === "in" ? p.x < 8.66 + 0.85 : p.x > 8.66 + 0.85))
        .reduce((a, b) =>
          Math.abs(b.y - target) < Math.abs(a.y - target) ? b : a
        );
    const outerDrop = 8.66 + 1.7 - near(0.55, "out").x;
    const innerRise = near(0.55, "in").x - 8.66;
    expect(innerRise).toBeLessThan(outerDrop);
  });

  it("rejects impossible dimensions", () => {
    expect(() => bandProfile({ ...RING, thickness: 0 })).toThrow(RangeError);
    expect(() => bandProfile({ ...RING, width: -1 })).toThrow(RangeError);
    expect(() => bandProfile({ ...RING, innerRadius: 0 })).toThrow(RangeError);
  });
});
