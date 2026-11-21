import { describe, expect, it } from "vitest";

import { brilliantHeights, IDEAL_BRILLIANT } from "./brilliant";
import { layoutRingHead } from "./ring-head";

const BASE = {
  innerRadius: 8.66,
  bandWidth: 2.2,
  bandThickness: 1.7,
  stoneDiameter: 5.2,
  prongs: 4 as const,
  halo: false,
  shoulderStones: 0,
};

describe("brilliantHeights", () => {
  it("gives crown and pavilion as fractions of the girdle diameter", () => {
    const h = brilliantHeights(IDEAL_BRILLIANT);
    expect(h.crown).toBeCloseTo(0.015 + 0.1478, 3);
    expect(h.pavilion).toBeCloseTo(0.015 + 0.4304, 3);
  });
});

describe("layoutRingHead", () => {
  const head = layoutRingHead(BASE);
  const Rs = 2.6;

  it("seats the stone so its culet clears the top of the band", () => {
    expect(head.outerRadius).toBeCloseTo(10.36, 6);
    expect(head.culetY).toBeGreaterThan(head.outerRadius);
    expect(head.crownTopY).toBeGreaterThan(head.girdleY);
  });

  it("makes one claw per prong, each rising from the band and gripping over the crown", () => {
    expect(head.prongs).toHaveLength(4);
    for (const prong of head.prongs) {
      const [bx, by, bz] = prong.points[0];
      expect(Math.abs(bz)).toBeLessThanOrEqual(BASE.bandWidth / 2);
      expect(Math.hypot(bx, by)).toBeLessThanOrEqual(head.outerRadius);
      const [tx, ty, tz] = prong.tip;
      expect(ty).toBeGreaterThan(head.girdleY);
      expect(ty).toBeLessThan(head.crownTopY);
      expect(Math.hypot(tx, tz)).toBeLessThan(Rs);
      // At girdle height the claw sits just outside the stone.
      const atGirdle = prong.points.find(
        (p) => Math.abs(p[1] - head.girdleY) < 1e-9
      )!;
      expect(Math.hypot(atGirdle[0], atGirdle[2])).toBeGreaterThan(Rs);
    }
  });

  it("spaces the claws evenly, offset 45 degrees from the finger axis for four", () => {
    const angles = head.prongs.map((p) => Math.atan2(p.tip[2], p.tip[0]));
    const deg = angles.map((a) =>
      Math.round(((a * 180) / Math.PI + 360) % 360)
    );
    expect(deg.sort((a, b) => a - b)).toEqual([45, 135, 225, 315]);
    expect(layoutRingHead({ ...BASE, prongs: 6 }).prongs).toHaveLength(6);
  });

  it("rings the centre stone with a halo of non-overlapping small stones", () => {
    const halo = layoutRingHead({ ...BASE, halo: true }).halo!;
    expect(halo.stones.length).toBeGreaterThanOrEqual(10);
    const [a, b] = halo.stones;
    const gap = Math.hypot(
      a.position[0] - b.position[0],
      a.position[2] - b.position[2]
    );
    expect(gap).toBeGreaterThanOrEqual(a.diameter);
    for (const s of halo.stones)
      expect(Math.hypot(s.position[0], s.position[2])).toBeGreaterThan(Rs);
    expect(head.halo).toBeNull();
  });

  it("sets shoulder stones in mirrored pairs on the band's outer surface", () => {
    const shoulders = layoutRingHead({ ...BASE, shoulderStones: 3 }).shoulders;
    expect(shoulders).toHaveLength(6);
    const right = shoulders.filter((s) => s.position[0] > 0);
    const left = shoulders.filter((s) => s.position[0] < 0);
    expect(right).toHaveLength(3);
    right.forEach((s, i) => {
      expect(left[i].position[0]).toBeCloseTo(-s.position[0], 9);
      const r = Math.hypot(s.position[0], s.position[1]);
      expect(r).toBeGreaterThan(head.outerRadius - s.diameter * 0.5);
      expect(r).toBeLessThanOrEqual(head.outerRadius);
      // Table faces straight out from the finger.
      expect(
        s.normal[0] * s.position[0] + s.normal[1] * s.position[1]
      ).toBeCloseTo(r, 6);
    });
  });

  it("reports bounds that contain the whole ring", () => {
    expect(head.bounds.minY).toBeCloseTo(-10.36, 6);
    expect(head.bounds.maxY).toBeCloseTo(head.crownTopY, 6);
    expect(head.bounds.maxX).toBeGreaterThanOrEqual(10.36);
  });
});
