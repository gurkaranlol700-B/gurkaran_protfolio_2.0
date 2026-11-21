// Ported from vaid-jewellers src/components/three/geometry/ring-head.ts (V4). Changes: none.

import { brilliantHeights } from "./brilliant";

/**
 * Where everything on a ring's head goes: the centre stone's seat, the claws
 * (prongs) as curves, the gallery wire, an optional halo and shoulder stones.
 * Pure numbers in millimetres, so the layout is testable and the component only
 * turns it into meshes.
 *
 * Frame: the finger runs along z, the band circles the origin in the xy plane, the
 * stone sits on top with its table facing +y.
 */

export type Vec3 = [number, number, number];

export type RingHeadInput = {
  innerRadius: number;
  bandWidth: number;
  bandThickness: number;
  stoneDiameter: number;
  prongs: 4 | 6;
  halo: boolean;
  /** Small stones per shoulder. */
  shoulderStones: number;
};

export type Prong = { points: Vec3[]; tip: Vec3; radius: number };
export type SmallStone = { position: Vec3; diameter: number };
export type ShoulderStone = SmallStone & { normal: Vec3 };

export type RingHeadLayout = {
  outerRadius: number;
  girdleY: number;
  crownTopY: number;
  culetY: number;
  prongs: Prong[];
  gallery: { y: number; radius: number; tube: number };
  halo: {
    stones: SmallStone[];
    y: number;
    radius: number;
    tube: number;
  } | null;
  shoulders: ShoulderStone[];
  bounds: { minY: number; maxY: number; maxX: number; maxZ: number };
};

/** Gap between the culet and the band, mm. */
const SEAT_CLEARANCE = 0.35;

export function layoutRingHead(input: RingHeadInput): RingHeadLayout {
  const {
    innerRadius,
    bandWidth,
    bandThickness,
    stoneDiameter: D,
    prongs: count,
  } = input;
  const outerRadius = innerRadius + bandThickness;
  const heights = brilliantHeights();
  const Rs = D / 2;
  const girdleY = outerRadius + heights.pavilion * D + SEAT_CLEARANCE;
  const crownTopY = girdleY + heights.crown * D;
  const culetY = girdleY - heights.pavilion * D;
  const crownH = heights.crown * D;

  const pr = Math.max(0.32, D * 0.065);
  const prongs: Prong[] = [];
  for (let k = 0; k < count; k += 1) {
    const a = ((k + 0.5) / count) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const bx = c * D * 0.16;
    const bz = s * Math.min(bandWidth * 0.4, D * 0.28);
    const base: Vec3 = [
      bx,
      Math.sqrt(outerRadius * outerRadius - bx * bx) - pr,
      bz,
    ];
    const low: Vec3 = [
      c * Rs * 0.62,
      culetY + (girdleY - culetY) * 0.3,
      s * Rs * 0.62,
    ];
    const girdle: Vec3 = [c * (Rs + pr * 0.55), girdleY, s * (Rs + pr * 0.55)];
    const tip: Vec3 = [
      c * (Rs - pr * 0.9),
      girdleY + crownH * 0.4,
      s * (Rs - pr * 0.9),
    ];
    prongs.push({ points: [base, low, girdle, tip], tip, radius: pr });
  }

  const gallery = { y: girdleY - D * 0.24, radius: Rs * 0.66, tube: pr * 0.75 };

  let halo: RingHeadLayout["halo"] = null;
  if (input.halo) {
    const d = Math.max(1, D * 0.22);
    const radius = Rs + d * 0.55 + 0.12;
    const n = Math.floor((2 * Math.PI * radius) / (d * 1.08));
    const y = girdleY - D * 0.04;
    const stones: SmallStone[] = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return {
        position: [Math.cos(a) * radius, y, Math.sin(a) * radius],
        diameter: d,
      };
    });
    halo = { stones, y: y - d * 0.42, radius, tube: d * 0.36 };
  }

  const shoulders: ShoulderStone[] = [];
  if (input.shoulderStones > 0) {
    const d = Math.min(1.4, bandWidth * 0.62);
    const seat = outerRadius - d * 0.1;
    const start = (D * 0.32 + d * 0.75) / outerRadius;
    const step = (d * 1.12) / outerRadius;
    for (let k = 0; k < input.shoulderStones; k += 1) {
      const t = start + k * step;
      for (const side of [1, -1]) {
        const normal: Vec3 = [side * Math.sin(t), Math.cos(t), 0];
        shoulders.push({
          position: [normal[0] * seat, normal[1] * seat, 0],
          normal,
          diameter: d,
        });
      }
    }
  }

  const haloExtent = halo ? halo.radius + halo.stones[0].diameter / 2 : 0;
  return {
    outerRadius,
    girdleY,
    crownTopY,
    culetY,
    prongs,
    gallery,
    halo,
    shoulders,
    bounds: {
      minY: -outerRadius,
      maxY: crownTopY,
      maxX: Math.max(outerRadius, Rs + pr, haloExtent),
      maxZ: Math.max(bandWidth / 2, Rs + pr, haloExtent),
    },
  };
}
