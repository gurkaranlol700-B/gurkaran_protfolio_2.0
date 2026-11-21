// Ported from vaid-jewellers src/components/three/geometry/brilliant.ts (V4). Changes: none.

import { BufferGeometry, Float32BufferAttribute } from "three";

/**
 * A procedurally built round-brilliant gem, the classic 57-facet diamond cut.
 *
 * Crown: 1 table + 8 star + 8 bezel (kite) + 16 upper-girdle facets.
 * Pavilion: 8 main (kite) + 16 lower-girdle facets, pointed culet.
 * Girdle: a 16-facet band.
 *
 * Every triangle has its own three vertices with one normal per facet (flat
 * shading); the index is the trivial 0..n-1, which three-mesh-bvh wants. That is
 * what makes a refraction shader show crisp light/dark facets instead of a glass
 * blob. Kite facets are made truly planar by placing the star and lower-girdle
 * points on the kites' symmetry lines, so both triangles of a kite share a normal.
 *
 * Units: girdle diameter 1, girdle centred on y = 0, table facing +y.
 */

export type BrilliantProportions = {
  /** Table width across corners, as a fraction of the girdle diameter. */
  table: number;
  crownAngleDeg: number;
  pavilionAngleDeg: number;
  /** Girdle thickness, fraction of diameter. */
  girdle: number;
  /** How far the star points reach from the table edge towards the girdle (0..1). */
  starFraction: number;
  /** How far the lower-girdle facets reach from the girdle towards the culet (0..1). */
  lowerHalfFraction: number;
};

/** Close to an "ideal" (Tolkowsky-style) cut. */
export const IDEAL_BRILLIANT: BrilliantProportions = {
  table: 0.57,
  crownAngleDeg: 34.5,
  pavilionAngleDeg: 40.75,
  girdle: 0.03,
  starFraction: 0.5,
  lowerHalfFraction: 0.77,
};

type V3 = readonly [number, number, number];

const R = 0.5;
const STEP8 = Math.PI / 4;
const HALF_STEP = Math.PI / 8;

function validate(p: BrilliantProportions): void {
  const inOpen = (v: number, lo: number, hi: number) => v > lo && v < hi;
  if (!inOpen(p.table, 0.2, 0.9))
    throw new RangeError("table must be between 0.2 and 0.9");
  if (!inOpen(p.crownAngleDeg, 10, 60))
    throw new RangeError("crown angle must be 10-60 degrees");
  if (!inOpen(p.pavilionAngleDeg, 20, 60))
    throw new RangeError("pavilion angle must be 20-60 degrees");
  if (!(p.girdle >= 0 && p.girdle < 0.2))
    throw new RangeError("girdle must be 0-0.2");
  if (!inOpen(p.starFraction, 0, 1))
    throw new RangeError("starFraction must be between 0 and 1");
  if (!inOpen(p.lowerHalfFraction, 0, 1))
    throw new RangeError("lowerHalfFraction must be between 0 and 1");
}

const polar = (radius: number, angle: number, y: number): V3 => [
  radius * Math.cos(angle),
  y,
  radius * Math.sin(angle),
];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * Heights from the girdle centre, as fractions of the girdle diameter: `crown` up
 * to the table, `pavilion` down to the culet.
 */
export function brilliantHeights(p: BrilliantProportions = IDEAL_BRILLIANT): {
  crown: number;
  pavilion: number;
} {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  return {
    crown: p.girdle / 2 + (R - p.table / 2) * Math.tan(rad(p.crownAngleDeg)),
    pavilion: p.girdle / 2 + R * Math.tan(rad(p.pavilionAngleDeg)),
  };
}

export function createBrilliantGeometry(
  overrides: Partial<BrilliantProportions> = {}
): BufferGeometry {
  const p = { ...IDEAL_BRILLIANT, ...overrides };
  validate(p);

  const tableR = p.table / 2;
  const yGirdleTop = p.girdle / 2;
  const yGirdleBottom = -p.girdle / 2;
  const heights = brilliantHeights(p);
  const yTable = heights.crown;
  const yCulet = -heights.pavilion;

  // Star point: the midpoint of two neighbouring star points must sit on the
  // table-corner -> girdle-main-point line, so each bezel kite is planar.
  const u = p.starFraction;
  const starR = (tableR + u * (R - tableR)) / Math.cos(HALF_STEP);
  const starY = yTable + u * (yGirdleTop - yTable);
  // Same rule on the pavilion for the main kites.
  const w = p.lowerHalfFraction;
  const lowR = (R * (1 - w)) / Math.cos(HALF_STEP);
  const lowY = yGirdleBottom + w * (yCulet - yGirdleBottom);

  const table = (i: number) => polar(tableR, i * STEP8, yTable);
  const star = (i: number) => polar(starR, i * STEP8 + HALF_STEP, starY);
  const girdleTop = (j: number) => polar(R, j * HALF_STEP, yGirdleTop);
  const girdleBottom = (j: number) => polar(R, j * HALF_STEP, yGirdleBottom);
  const low = (i: number) => polar(lowR, i * STEP8 + HALF_STEP, lowY);
  const culet: V3 = [0, yCulet, 0];

  const positions: number[] = [];
  const normals: number[] = [];

  /** Add a triangle wound counter-clockwise when seen from outside. */
  const tri = (a: V3, b: V3, c: V3) => {
    let n = cross(sub(b, a), sub(c, a));
    const centroid: V3 = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3,
    ];
    let [first, second] = [b, c];
    // The stone is convex around the origin: an inward normal means flip the winding.
    if (n[0] * centroid[0] + n[1] * centroid[1] + n[2] * centroid[2] < 0) {
      n = [-n[0], -n[1], -n[2]];
      [first, second] = [c, b];
    }
    const len = Math.hypot(n[0], n[1], n[2]);
    positions.push(...a, ...first, ...second);
    for (let k = 0; k < 3; k += 1)
      normals.push(n[0] / len, n[1] / len, n[2] / len);
  };

  // Table: a fan over the octagon.
  for (let i = 1; i < 7; i += 1) tri(table(0), table(i), table(i + 1));

  for (let i = 0; i < 8; i += 1) {
    const next = (i + 1) % 8;
    const prev = (i + 7) % 8;
    // Star facet.
    tri(table(i), table(next), star(i));
    // Bezel kite: table corner, two star points, girdle main point.
    tri(table(i), star(prev), girdleTop(2 * i));
    tri(table(i), girdleTop(2 * i), star(i));
    // Upper-girdle pair.
    tri(star(i), girdleTop(2 * i), girdleTop(2 * i + 1));
    tri(star(i), girdleTop(2 * i + 1), girdleTop((2 * i + 2) % 16));
    // Pavilion main kite.
    tri(girdleBottom(2 * i), low(prev), culet);
    tri(girdleBottom(2 * i), culet, low(i));
    // Lower-girdle pair.
    tri(low(i), girdleBottom(2 * i), girdleBottom(2 * i + 1));
    tri(low(i), girdleBottom(2 * i + 1), girdleBottom((2 * i + 2) % 16));
  }

  // Girdle band: 16 vertical facets.
  for (let j = 0; j < 16; j += 1) {
    const k = (j + 1) % 16;
    tri(girdleTop(j), girdleTop(k), girdleBottom(k));
    tri(girdleTop(j), girdleBottom(k), girdleBottom(j));
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setIndex(Array.from({ length: positions.length / 3 }, (_, i) => i));
  geometry.computeBoundingSphere();
  return geometry;
}
