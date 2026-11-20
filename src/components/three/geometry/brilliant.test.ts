import { describe, expect, it } from "vitest";

import { createBrilliantGeometry } from "./brilliant";

type V3 = [number, number, number];

function triangles(geometry: ReturnType<typeof createBrilliantGeometry>) {
  const pos = geometry.getAttribute("position");
  const nor = geometry.getAttribute("normal");
  const tris: { a: V3; b: V3; c: V3; n: V3 }[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const v = (k: number): V3 => [pos.getX(k), pos.getY(k), pos.getZ(k)];
    tris.push({
      a: v(i),
      b: v(i + 1),
      c: v(i + 2),
      n: [nor.getX(i), nor.getY(i), nor.getZ(i)],
    });
  }
  return tris;
}

describe("createBrilliantGeometry", () => {
  const geometry = createBrilliantGeometry();
  const tris = triangles(geometry);

  it("is 110 triangles with their own vertices (flat shading), trivially indexed", () => {
    // table 6 + star 8 + bezel kites 16 + upper girdle 16 + girdle band 32
    // + pavilion main kites 16 + lower girdle 16 = 110
    expect(geometry.getAttribute("position").count).toBe(330);
    // An index lets three-mesh-bvh (MeshRefractionMaterial) use it without a
    // "toNonIndexed(): already non-indexed" console warning.
    const index = geometry.index!;
    expect(index.count).toBe(330);
    expect([index.getX(0), index.getX(1), index.getX(329)]).toEqual([
      0, 1, 329,
    ]);
  });

  it("has 73 distinct planar facets: 57 brilliant facets + a 16-facet girdle", () => {
    // If the kites were not planar, their two triangles would disagree and we'd see 89.
    const fixed = (x: number) => (Math.abs(x) < 5e-5 ? 0 : x).toFixed(4);
    const keys = new Set(tris.map((t) => t.n.map(fixed).join(",")));
    expect(keys.size).toBe(73);
  });

  it("has finite, unit-length normals that all point outwards", () => {
    for (const t of tris) {
      const len = Math.hypot(...t.n);
      expect(Number.isFinite(len)).toBe(true);
      expect(len).toBeCloseTo(1, 6);
      // The stone is convex and contains the origin, so every face faces away from it.
      const centroid = [0, 1, 2].map((k) => (t.a[k] + t.b[k] + t.c[k]) / 3);
      const facing =
        centroid[0] * t.n[0] + centroid[1] * t.n[1] + centroid[2] * t.n[2];
      expect(facing).toBeGreaterThan(0);
    }
  });

  it("is convex: no vertex lies in front of any facet plane", () => {
    const pos = geometry.getAttribute("position");
    let worst = -Infinity;
    for (const t of tris) {
      const d = t.n[0] * t.a[0] + t.n[1] * t.a[1] + t.n[2] * t.a[2];
      for (let i = 0; i < pos.count; i += 1) {
        const s =
          t.n[0] * pos.getX(i) +
          t.n[1] * pos.getY(i) +
          t.n[2] * pos.getZ(i) -
          d;
        worst = Math.max(worst, s);
      }
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it("is 1 unit across the girdle with Tolkowsky-style depth", () => {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    expect(box.max.x - box.min.x).toBeCloseTo(1, 6);
    expect(box.max.z - box.min.z).toBeCloseTo(1, 6);
    // crown (0.5 - 0.285) * tan 34.5deg = 0.1478, girdle 0.03, pavilion 0.5 * tan 40.75deg = 0.4304
    expect(box.max.y).toBeCloseTo(0.015 + 0.1478, 3);
    expect(box.min.y).toBeCloseTo(-0.015 - 0.4304, 3);
  });

  it("has a flat table on top", () => {
    const top = tris.filter((t) => t.n[1] > 0.9999);
    expect(top.length).toBe(6);
  });

  it("has eight-fold symmetry about the vertical axis", () => {
    const key = (x: number, y: number, z: number) =>
      [x, y, z].map((v) => (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4)).join(",");
    const pos = geometry.getAttribute("position");
    const original = new Set<string>();
    const rotated = new Set<string>();
    const a = Math.PI / 4;
    for (let i = 0; i < pos.count; i += 1) {
      const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      original.add(key(x, y, z));
      rotated.add(
        key(
          x * Math.cos(a) - z * Math.sin(a),
          y,
          x * Math.sin(a) + z * Math.cos(a)
        )
      );
    }
    expect([...rotated].every((k) => original.has(k))).toBe(true);
  });

  it("accepts custom proportions", () => {
    const deep = createBrilliantGeometry({ pavilionAngleDeg: 43 });
    deep.computeBoundingBox();
    expect(deep.boundingBox!.min.y).toBeCloseTo(
      -0.015 - 0.5 * Math.tan((43 * Math.PI) / 180),
      4
    );
  });

  it("rejects impossible proportions", () => {
    expect(() => createBrilliantGeometry({ table: 1.2 })).toThrow(RangeError);
    expect(() => createBrilliantGeometry({ starFraction: 0 })).toThrow(
      RangeError
    );
  });
});
